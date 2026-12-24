/**
 * Terrain v2 check (#18), production preview, fixed steps:
 *  - chunk LOD: nodes selected at the default view (≤ 60) and per level
 *  - one 6 m crater re-uploads < 400 KB (mesh rows + damage rows)
 *  - 200 craters in a row all succeed; carve + physics + chunk work per crater < 33 ms
 *  - no floating ground cover after a 10 m crater and a 60 m cut
 *    (every visible instance in the area: |Y − heightAt| ≤ 5 cm)
 *  - LOD seam sweep from 4 angles + before/after shots → docs/shots/18/
 *
 *   npm run terrain:check            # previews dist/ (run `npm run build` first)
 */
import { mkdirSync } from 'node:fs';
import { launchChromium, closeBrowser, captureErrors, debug, openGame, startPreview, waitForPlaying } from './lib/harness';

interface CarveResult {
  ok: boolean;
  ms: number;
  meshBytes: number;
  damageBytes: number;
  nodes: number;
}

interface Sample {
  x: number;
  z: number;
  error: number;
}

const OUT = 'docs/shots/18';
const SHOTS = process.env.TERRAIN_SHOTS !== '0';

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.TERRAIN_PORT ?? 4197));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  let failed = false;
  const fail = (message: string): void => {
    failed = true;
    console.log(`FAIL ${message}`);
  };
  const ok = (message: string): void => console.log(`ok   ${message}`);
  const shot = async (name: string, cam: [number, number, number], look: [number, number, number]): Promise<void> => {
    if (!SHOTS) return;
    await debug(
      page,
      `(async () => { __a.camera({ x: ${cam[0]}, y: ${cam[1]}, z: ${cam[2]} }, { x: ${look[0]}, y: ${look[1]}, z: ${look[2]} }); __a.terrain.prepare(true); await __a.screenshotReady(3); })()`,
    );
    await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 80 });
  };

  try {
    await openGame(page, url, 'play=1&sandbox=1&lasting=1&seed=5&debug=1&mute=1');
    await waitForPlaying(page);
    await debug(page, `(async () => { __a.pause(); await __a.step(10); })()`);

    // ---- LOD selection at the default follow view ----------------------------------
    const view = await debug<{ chunks: { drawn: number; inView: number; drawnPerLevel: number[]; cached: number }; size: number }>(page, `__a.terrain.stats()`);
    const draws = await debug<number>(page, `__a.state().drawCalls ?? __a.perf().drawCalls ?? 0`);
    const lod = view.chunks;
    const summary = `map ${view.size} m · terrain draw calls at the default view ${lod.inView} (selected ${lod.drawn}, L0-L3 ${lod.drawnPerLevel.join('/')}) · cached ${lod.cached} · scene draw calls ${draws}`;
    if (lod.inView > 60) fail(summary);
    else ok(summary);

    // ---- one 6 m crater: bytes uploaded ------------------------------------------------
    const start = await debug<{ x: number; z: number }>(page, `__a.state().player.pos`);
    const cx = start.x + 4;
    const cz = start.z - 14;
    const one = await debug<CarveResult>(page, `__a.terrain.carve(${cx}, ${cz}, 6, 3)`);
    const kb = (one.meshBytes + one.damageBytes) / 1024;
    if (!one.ok || kb >= 400) fail(`6 m crater: ok ${one.ok}, ${kb.toFixed(0)} KB uploaded`);
    else ok(`6 m crater re-uploads ${kb.toFixed(0)} KB (mesh ${(one.meshBytes / 1024).toFixed(0)} KB in ${one.nodes} nodes, damage ${(one.damageBytes / 1024).toFixed(0)} KB) · carve ${one.ms.toFixed(1)} ms`);
    await debug(page, `(async () => { await __a.step(2); })()`);
    await shot('crater-6m', [cx + 14, 9, cz + 12], [cx, 0, cz]);

    // ---- 200 craters in a row -----------------------------------------------------------
    const loop = await debug<{ okCount: number; worst: number; worstCarve: number; worstPhys: number; p50: number }>(
      page,
      `(async () => {
        const times = [];
        let okCount = 0, worstCarve = 0, worstPhys = 0;
        for (let i = 0; i < 200; i++) {
          const a = i * 2.39996;
          const r = 8 + (i % 25) * 1.9;
          const x = ${start.x} + Math.cos(a) * r;
          const z = ${start.z} + Math.sin(a) * r;
          const t0 = performance.now();
          const res = __a.terrain.carve(x, z, 2 + (i % 7), 0.6 + (i % 5) * 0.5);
          await __a.step(1, { render: false });
          const phys = __a.physics.stats().terrainRebuildMs;
          if (res.ok) okCount++;
          worstCarve = Math.max(worstCarve, res.ms);
          worstPhys = Math.max(worstPhys, phys);
          times.push(res.ms + phys);
          void t0;
        }
        times.sort((p, q) => p - q);
        return { okCount, worst: times[times.length - 1], worstCarve, worstPhys, p50: times[100] };
      })()`,
    );
    if (loop.okCount !== 200 || loop.worst > 33) fail(`200 craters: ${loop.okCount} succeeded, worst ${loop.worst.toFixed(1)} ms`);
    else ok(`200 craters in a row: all succeeded · per crater p50 ${loop.p50.toFixed(1)} ms, worst ${loop.worst.toFixed(1)} ms (carve ${loop.worstCarve.toFixed(1)}, physics ${loop.worstPhys.toFixed(1)})`);
    await debug(page, `(async () => { __a.teleport(${start.x}, ${start.z}); await __a.step(3); })()`);
    await shot('crater-field', [start.x + 40, 34, start.z + 46], [start.x, 0, start.z]);

    // ---- no floating ground cover --------------------------------------------------------
    await debug(page, `(async () => { __a.training?.reset?.(); })()`);
    const spot = { x: -8, z: 34 };
    const before = await debug<Sample[]>(page, `__a.terrain.sample(${spot.x}, ${spot.z}, 14, 4000)`);
    await debug(page, `(async () => { __a.damageWorld('crater', { x: ${spot.x}, z: ${spot.z}, radius: 10, depth: 4 }); await __a.step(2); })()`);
    const after = await debug<Sample[]>(page, `__a.terrain.sample(${spot.x}, ${spot.z}, 16, 4000)`);
    const worstCrater = after.reduce((m, s) => Math.max(m, Math.abs(s.error)), 0);
    if (worstCrater > 0.05) fail(`10 m crater: ${after.length} instances, worst |ΔY| ${worstCrater.toFixed(3)} m`); // none is fine: since #128 the meadow is blade grass, which reads the ground itself
    else ok(`10 m crater: ${after.length} visible instances within 16 m all on the ground (worst ${(worstCrater * 100).toFixed(1)} cm; ${before.length - Math.min(before.length, after.length)} burned away)`);
    await shot('crater-10m-grass', [spot.x + 13, 6.5, spot.z + 15], [spot.x, -1, spot.z]);

    const cutZ = 44;
    const path = Array.from({ length: 13 }, (_, i) => ({ x: -36 + i * 5, z: cutZ + Math.sin(i * 0.6) * 3 }));
    await debug(page, `(async () => { __a.damageWorld('cut', { path: ${JSON.stringify(path)}, width: 2.6, depth: 2.4 }); await __a.step(2); })()`);
    let cutSamples: Sample[] = [];
    for (const p of path) cutSamples = cutSamples.concat(await debug<Sample[]>(page, `__a.terrain.sample(${p.x}, ${p.z}, 6, 400)`));
    const worstCut = cutSamples.reduce((m, s) => Math.max(m, Math.abs(s.error)), 0);
    if (cutSamples.length === 0 || worstCut > 0.05) fail(`60 m cut: ${cutSamples.length} instances, worst |ΔY| ${worstCut.toFixed(3)} m`);
    else ok(`60 m cut: ${cutSamples.length} visible instances along it all on the ground (worst ${(worstCut * 100).toFixed(1)} cm)`);
    await shot('cut-60m', [-2, 16, cutZ + 26], [-4, 0, cutZ]);

    // ---- LOD seam sweep -------------------------------------------------------------------
    const angles: Array<[string, [number, number, number], [number, number, number]]> = [
      ['seams-north', [0, 60, 160], [0, 0, 0]],
      ['seams-east', [-170, 55, 10], [40, 0, 0]],
      ['seams-south', [20, 48, -175], [0, 4, 40]],
      ['seams-low', [150, 14, 150], [0, 6, 0]],
    ];
    for (const [name, cam, look] of angles) await shot(name, cam, look);
    ok(`LOD seam sweep: ${angles.map((a) => a[0]).join(', ')} → ${OUT}/`);

    // ---- the passes lead out; the veil turns you back ---------------------------------
    const passes: Array<[string, number]> = [
      ['south', Math.atan2(93, 9)],
      ['west', Math.atan2(11, -100.5)],
      ['east', Math.atan2(43, 89.5)],
      ['north-west', Math.atan2(-81, -71)],
    ];
    const reached: string[] = [];
    for (const [name, angle] of passes) {
      const c = Math.cos(angle);
      const s2 = Math.sin(angle);
      const along = await debug<number>(
        page,
        `(async () => {
          __a.teleport(${c * 72}, ${s2 * 72});
          await __a.step(2, { render: false });
          __a.physics.walkTo(${c * 150}, ${s2 * 150});
          for (let i = 0; i < 900; i++) {
            await __a.step(1, { render: false });
            const p = __a.state().player.pos;
            if (p.x * ${c} + p.z * ${s2} > 146) break;
          }
          const p = __a.state().player.pos;
          return p.x * ${c} + p.z * ${s2};
        })()`,
      );
      if (along < 140) fail(`${name} pass: walking out stalled ${along.toFixed(1)} m from the centre`);
      else reached.push(`${name} ${along.toFixed(0)} m`);
    }
    if (reached.length === passes.length) ok(`walked out through every pass: ${reached.join(', ')}`);
    const edge = await debug<{ max: number; rest: number }>(
      page,
      `(async () => {
        __a.teleport(1262, 640);
        await __a.step(2, { render: false });
        __a.physics.walkTo(1350, 640);
        let max = 0;
        for (let i = 0; i < 600; i++) {
          await __a.step(1, { render: false });
          max = Math.max(max, __a.state().player.pos.x);
        }
        return { max, rest: __a.state().player.pos.x };
      })()`,
    );
    if (edge.max > 1290.01 || edge.rest > 1284) fail(`edge: reached x ${edge.max.toFixed(1)}, rests at ${edge.rest.toFixed(1)}`);
    else ok(`walking at the edge: furthest x ${edge.max.toFixed(1)} (hard edge 1290), the veil's push holds the player at ${edge.rest.toFixed(1)}`);
    await shot('veil-edge', [1256, 6, 650], [1290, 8, 634]);

    // ---- persistence: edits survive a reload; a new journey clears them ----------------
    await debug(page, `(async () => { __a.start({ classId: 'mage' }); __a.pause(); await __a.step(3, { render: false }); })()`);
    const px = 22;
    const pz = -8;
    const base = await debug<number>(page, `__a.terrain.heightAt(${px}, ${pz})`);
    await debug(page, `(async () => { __a.damageWorld('crater', { x: ${px}, z: ${pz}, radius: 7, depth: 3 }); await __a.step(2, { render: false }); __a.save(); })()`);
    const carved = await debug<number>(page, `__a.terrain.heightAt(${px}, ${pz})`);
    const savedEdits = await page.evaluate(() => (JSON.parse(localStorage.getItem('aurelith.save.v1') ?? '{}') as { version?: number; world?: { edits?: unknown[] } }));
    await openGame(page, url, 'lasting=1&seed=5&debug=1&mute=1');
    await page.waitForSelector('#btn-continue', { state: 'visible', timeout: 30_000 });
    await page.click('#btn-continue');
    // Continue plays the arrival intro; software GL runs it slowly.
    await waitForPlaying(page, { timeout: 180_000 });
    const reloaded = await debug<number>(page, `__a.terrain.heightAt(${px}, ${pz})`);
    const reloadedEdits = await debug<number>(page, `__a.terrain.stats().edits`);
    if ((savedEdits.version ?? 0) < 2 || !savedEdits.world?.edits?.length || Math.abs(reloaded - carved) > 0.01 || reloadedEdits !== savedEdits.world.edits.length) {
      fail(`persistence: save v${savedEdits.version} with ${savedEdits.world?.edits?.length ?? 0} edits; ground ${base.toFixed(2)} → ${carved.toFixed(2)} → reloaded ${reloaded.toFixed(2)} (${reloadedEdits} edits)`);
    } else ok(`persistence: save v${savedEdits.version} keeps ${reloadedEdits} edit(s); after reload + Continue the crater floor is ${reloaded.toFixed(2)} m (was ${base.toFixed(2)})`);
    await debug(page, `(async () => { __a.start({ classId: 'mage' }); __a.pause(); await __a.step(2, { render: false }); __a.save(); })()`);
    const fresh = await debug<number>(page, `__a.terrain.heightAt(${px}, ${pz})`);
    const freshSave = await page.evaluate(() => (JSON.parse(localStorage.getItem('aurelith.save.v1') ?? '{}') as { world?: { edits?: unknown[] } }).world?.edits?.length ?? -1);
    if (Math.abs(fresh - base) > 0.01 || freshSave !== 0) fail(`new journey: ground ${fresh.toFixed(2)} (base ${base.toFixed(2)}), saved edits ${freshSave}`);
    else ok('a new journey (Begin Anew) restores the ground and saves no edits');

    if (errors.length) fail(`console errors: ${errors.join(' | ')}`);
    console.log(failed ? 'TERRAIN FAIL' : 'TERRAIN PASS');
    if (failed) process.exitCode = 1;
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
