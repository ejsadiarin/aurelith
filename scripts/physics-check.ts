/**
 * Physics acceptance (#5), driven through the debug API on a production
 * preview at a fixed 60 Hz step:
 *   - walk into a hut for 2 s: the hero never enters its body-height footprint
 *   - shove enemies into the hut and into each other: no tunnelling, the hit one is pushed
 *   - 300 debris bodies: physics step time while flying and once settled
 *   - break the hut: rubble piles (pieces resting on pieces) + screenshot
 *   - 5 × (debris, reset): `world.bodies.len()` stays at its baseline
 *
 *   npm run physics:check            (or SMOKE_URL=http://100.94.168.122:4180 …)
 */
import { mkdirSync } from 'node:fs';
import { launchChromium, captureErrors, closeBrowser, debug, openGame, startPreview, waitForPlaying } from './lib/harness';

interface Bounds {
  kind: string;
  alive: boolean;
  min: number[];
  max: number[];
}

async function main(): Promise<void> {
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.PHYS_PORT ?? 4196));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  // Small while stepping (software GL is slow); full size only for the screenshots.
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const errors = captureErrors(page);
  let failed = false;
  const fail = (message: string): void => {
    failed = true;
    console.log(`FAIL ${message}`);
  };
  const ok = (message: string): void => console.log(`ok   ${message}`);

  try {
    await openGame(page, url, 'play=1&sandbox=1&lasting=1&seed=5&debug=1&mute=1');
    await waitForPlaying(page);
    await debug(page, `(async () => { __a.pause(); await __a.step(5, { render: false }); })()`);
    const props = await debug<Bounds[]>(page, `__a.physics.props()`);
    const hut = props[0];
    console.log(`hut footprint x ${hut.min[0].toFixed(2)}..${hut.max[0].toFixed(2)} z ${hut.min[2].toFixed(2)}..${hut.max[2].toFixed(2)}`);

    // ---- walk into the hut ------------------------------------------------------
    const walk = async (fromX: number, fromZ: number, toX: number, toZ: number): Promise<Array<{ x: number; z: number }>> =>
      debug(
        page,
        `(async () => {
          __a.teleport(${fromX}, ${fromZ});
          await __a.step(2, { render: false });
          __a.physics.walkTo(${toX}, ${toZ});
          const out = [];
          for (let i = 0; i < 120; i++) {
            await __a.step(1, { render: false });
            const p = __a.state().player.pos;
            out.push({ x: p.x, z: p.z });
          }
          return out;
        })()`,
      );
    const cx = (hut.min[0] + hut.max[0]) / 2;
    const cz = (hut.min[2] + hut.max[2]) / 2;
    const east = await walk(hut.max[0] + 3, cz, cx, cz);
    const south = await walk(cx, hut.max[2] + 3, cx, cz);
    const inside = (p: { x: number; z: number }): boolean =>
      p.x > hut.min[0] && p.x < hut.max[0] && p.z > hut.min[2] && p.z < hut.max[2];
    const eastIn = east.filter(inside).length;
    const southIn = south.filter(inside).length;
    const eastStop = east[east.length - 1];
    const southStop = south[south.length - 1];
    if (eastIn + southIn > 0) fail(`hero entered the hut footprint on ${eastIn + southIn} frames`);
    else ok(`walk into hut 2 s ×2: stopped at x ${eastStop.x.toFixed(2)} (wall ${hut.max[0].toFixed(2)}), z ${southStop.z.toFixed(2)} (wall ${hut.max[2].toFixed(2)})`);
    if (Math.abs(eastStop.x - east[90].x) > 0.05) fail('hero still pushing into the wall after 1.5 s');

    // ---- enemies into walls and into each other -------------------------------
    const shove = await debug<{ golem: { x: number; z: number }; wisp0: { x: number; z: number }; wisp: { x: number; z: number }; inside: number }>(
      page,
      `(async () => {
        __a.teleport(${hut.max[0] + 9}, ${cz});
        await __a.step(2, { render: false });
        const g = __a.spawnEnemy('golem', ${hut.max[0] + 3}, ${cz});
        const w = __a.spawnEnemy('wisp', ${hut.max[0] + 3}, ${cz + 2.6});
        await __a.step(2, { render: false });
        const find = (id) => __a.state().enemies.find((e) => e.id === id);
        const wisp0 = { ...find(w).pos };
        // A heavy hit straight into the wall, then one into the wisp.
        __a.physics.shove(g, -1, 0, 6);
        let inside = 0;
        for (let i = 0; i < 40; i++) {
          await __a.step(1, { render: false });
          const p = find(g).pos;
          if (p.x > ${hut.min[0]} && p.x < ${hut.max[0]} && p.z > ${hut.min[2]} && p.z < ${hut.max[2]}) inside++;
        }
        const golem = { ...find(g).pos };
        // Then straight at the wisp.
        const wp = find(w).pos;
        wisp0.x = wp.x; wisp0.z = wp.z;
        __a.physics.shove(g, wp.x - golem.x, wp.z - golem.z, 6);
        await __a.step(30, { render: false });
        const wisp = { ...find(w).pos };
        return { golem, wisp0, wisp, inside };
      })()`,
    );
    if (shove.inside > 0) fail(`golem tunnelled into the hut on ${shove.inside} frames`);
    else ok(`golem knocked into the hut wall stops at x ${shove.golem.x.toFixed(2)} (wall ${hut.max[0].toFixed(2)})`);
    const pushed = Math.hypot(shove.wisp.x - shove.wisp0.x, shove.wisp.z - shove.wisp0.z);
    if (pushed < 0.4) fail(`knocked golem did not shove the wisp (${pushed.toFixed(2)} m)`);
    else ok(`knocked golem shoved the wisp ${pushed.toFixed(2)} m`);

    // ---- 300 debris bodies ------------------------------------------------------
    const perf = await debug<{ spawned: number; flying: number[]; settled: number[]; bodies: number; rebuild: number }>(
      page,
      `(async () => {
        __a.physics.reset();
        __a.teleport(0, 34);
        await __a.step(2, { render: false });
        const spawned = __a.physics.spawnDebris(2, 40, 150, 'stone') + __a.physics.spawnDebris(-2, 40, 150, 'wood');
        const flying = [];
        for (let i = 0; i < 90; i++) { await __a.step(1, { render: false }); flying.push(__a.physics.stats().stepMs); }
        await __a.step(240, { render: false });
        const settled = [];
        for (let i = 0; i < 60; i++) { await __a.step(1, { render: false }); settled.push(__a.physics.stats().stepMs); }
        __a.damageWorld('crater', { x: 20, z: 40, radius: 3, depth: 0.8 });
        await __a.step(1, { render: false });
        return { spawned, flying, settled, bodies: __a.physics.stats().worldBodies, rebuild: __a.physics.stats().terrainRebuildMs };
      })()`,
    );
    const stat = (xs: number[]): string => {
      const sorted = [...xs].sort((a, b) => a - b);
      return `p50 ${sorted[Math.floor(sorted.length / 2)].toFixed(2)} ms · max ${sorted[sorted.length - 1].toFixed(2)} ms`;
    };
    if (perf.spawned < 300) fail(`only ${perf.spawned} debris bodies spawned (budget?)`);
    console.log(`perf 300 bodies: flying ${stat(perf.flying)} · settled ${stat(perf.settled)} · heightfield rebuild ${perf.rebuild.toFixed(2)} ms`);

    // ---- break the hut: rubble piles ----------------------------------------------
    const pile = await debug<{ pieces: number }>(
      page,
      `(async () => {
        __a.physics.reset();
        await __a.step(2, { render: false });
        __a.teleport(${hut.max[0] + 7}, ${cz + 4});
        // #22: buildings break member by member; a hut-wide blast levels it.
        __a.damageWorld('crater', { x: ${cx}, z: ${cz}, radius: 4.5, depth: 0.05 });
        await __a.step(330, { render: false });
        const s = __a.physics.stats();
        // #22: a hut now comes apart into member pieces and chunks as well as debris.
        return { pieces: s.debrisBodies + __a.slices.stats().pieces };
      })()`,
    );
    mkdirSync('docs/shots/5', { recursive: true });
    await page.setViewportSize({ width: 1280, height: 720 });
    await debug(page, `(async () => { __a.camera({ x: ${cx + 6.5}, y: 4.6, z: ${cz - 5} }, { x: ${cx}, y: 0.5, z: ${cz} }); await __a.screenshotReady(3); })()`);
    await page.screenshot({ path: 'docs/shots/5/hut-rubble.jpg', type: 'jpeg', quality: 82 });
    await debug(page, `(async () => { __a.physics.toggle(true); await __a.screenshotReady(3); })()`);
    await page.screenshot({ path: 'docs/shots/5/hut-rubble-colliders.jpg', type: 'jpeg', quality: 82 });
    await debug(page, `(async () => { __a.physics.toggle(false); __a.clearCamera(); })()`);
    await page.setViewportSize({ width: 640, height: 360 });
    if (pile.pieces < 40) fail(`hut break left only ${pile.pieces} rubble bodies`);
    else ok(`hut break: ${pile.pieces} rubble bodies → docs/shots/5/hut-rubble.jpg`);

    // ---- resets don't leak --------------------------------------------------------
    const counts = await debug<number[]>(
      page,
      `(async () => {
        const out = [];
        for (let i = 0; i < 5; i++) {
          __a.physics.spawnDebris(4, 36, 120, i % 2 ? 'wood' : 'stone');
          __a.damageWorld('crater', { x: ${cx}, z: ${cz}, radius: 0.6, depth: 0.05 });
          await __a.step(40, { render: false });
          __a.physics.reset();
          await __a.step(2, { render: false });
          out.push(__a.physics.stats().worldBodies);
        }
        return out;
      })()`,
    );
    if (new Set(counts).size !== 1) fail(`bodies after resets drift: ${counts.join(', ')}`);
    else ok(`5 resets: world.bodies.len() = ${counts[0]} every time`);

    if (errors.length > 0) fail(`console errors:\n${errors.join('\n')}`);
  } finally {
    await closeBrowser(browser);
    preview?.stop();
  }
  console.log(failed ? 'PHYSICS FAIL' : 'PHYSICS PASS');
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
