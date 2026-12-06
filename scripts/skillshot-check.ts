/**
 * Skill-shot aiming + attack-move check (#31), with real key and mouse events
 * at a fixed 60 Hz step in the Training Grounds:
 *  - every keyed art enters aiming on keydown, shows its preview, and casts on
 *    keyup at exactly the preview point (cast event point == preview point)
 *  - Zoltraak's preview reach grows monotonically while held and the charged
 *    shot runs the full 82 m
 *  - right-click and Esc cancel without casting; another art switches the aim;
 *    left-click confirms; Quick cast fires on press
 *  - per class: clicking an out-of-range dummy shows the reach ring with the
 *    class radius, walks into reach and strikes without further input
 *  - W, Space, a ground click and another dummy each end/redirect the chase
 *    within one frame
 *
 *   npm run aim:check                  # previews dist/ (run `npm run build` first)
 *   SMOKE_URL=http://localhost:5173 npm run aim:check
 */
import { mkdirSync } from 'node:fs';
import { launchChromium, closeBrowser, captureErrors, debug, openGame, startPreview, waitForPlaying } from './lib/harness';

interface AimState {
  mode: string;
  aiming: string | null;
  key: string | null;
  ratio: number;
  preview: { kind: string; pointX: number; pointZ: number; length: number; reach: number; radius: number; charged: boolean } | null;
  visible: boolean;
  last: { spell: string; preview: { x: number; z: number }; length: number; radius: number; charged: boolean } | null;
  lastCast: { id: string; x: number; z: number; time: number } | null;
  chase: { active: boolean; target: number | 'prop' | null; moving: boolean; reach: number; ring: boolean; inReach: boolean; lastEnd: string | null };
}

const ARTS: Array<{ spell: string; code: string; kind: string }> = [
  { spell: 'starfall', code: 'Digit1', kind: 'circle' },
  { spell: 'nova', code: 'Digit2', kind: 'self' },
  { spell: 'beam', code: 'Digit3', kind: 'line' },
  { spell: 'mend', code: 'Digit4', kind: 'self' },
  { spell: 'zoltraak', code: 'Digit5', kind: 'line' },
  { spell: 'purple', code: 'Digit6', kind: 'line' },
  { spell: 'rasengan', code: 'Digit7', kind: 'arrow' },
  { spell: 'thunder', code: 'Digit0', kind: 'circle' },
  { spell: 'ward', code: 'KeyQ', kind: 'self' },
  { spell: 'breath', code: 'Digit8', kind: 'self' },
];

const CLASS_REACH: Record<string, number> = { mage: 13, warrior: 4.8, ranger: 16.5 };

async function main(): Promise<void> {
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.AIM_PORT ?? 4196));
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

  const aim = (): Promise<AimState> => debug<AimState>(page, '__a.aim.state()');
  const step = (frames: number, render = false): Promise<unknown> =>
    debug(page, `(async () => { await __a.step(${frames}${render ? '' : ', { render: false }'}); })()`);
  /** Put the cursor on a world point: the debug hook and a real mouse move. */
  const cursor = async (x: number, z: number): Promise<{ clientX: number; clientY: number } | null> => {
    const at = await debug<{ clientX: number; clientY: number } | null>(page, `__a.aim.cursor(${x}, ${z})`);
    if (at) await page.mouse.move(at.clientX, at.clientY);
    return at;
  };
  const project = (x: number, y: number, z: number): Promise<{ clientX: number; clientY: number } | null> =>
    debug(page, `__a.aim.project(${x}, ${y}, ${z})`);
  const near = (a: number, b: number, tol = 0.05): boolean => Math.abs(a - b) <= tol;

  const enterTraining = async (classId: string): Promise<void> => {
    await debug(page, `(async () => {
      __a.resume();
      __a.start({ training: true, classId: '${classId}' });
    })()`);
    await waitForPlaying(page);
    await debug(page, `(async () => {
      __a.training.toggle('noCooldowns', true);
      __a.training.toggle('infiniteFocus', true);
      __a.training.toggle('godMode', true);
      __a.training.toggle('freezeDummies', true);
      __a.training.clear();
      __a.teleport(0, 30);
      __a.pause();
      await __a.step(20, { render: false });
    })()`);
  };

  try {
    await openGame(page, url, 'play=1&training=1&seed=7&debug=1&mute=1');
    await waitForPlaying(page);
    await enterTraining('mage');
    const hero = (await debug<{ x: number; z: number }>(page, '__a.state().player.pos'));
    // The Grounds camera looks down −z from behind the hero: aim ahead of it.
    const target = { x: hero.x + 5, z: hero.z - 11 };

    // ---- every keyed art: aim on press, cast at the preview on release ---------------
    const failures: string[] = [];
    for (const art of ARTS) {
      // Fresh ground each art: rubble from the last cast would move the cursor ray.
      await debug(page, `(async () => { __a.training.reset(); __a.teleport(${hero.x}, ${hero.z}); })()`);
      // Rendered frames: the reset rebuilds terrain chunks on a per-frame budget,
      // and the cursor ray needs that ground in place.
      await step(8, true);
      const diagAt = await cursor(target.x, target.z);
      if (!diagAt) failures.push(`${art.spell}: target off screen`);
      await step(2);
      const diagHero = await debug(page, '__a.state().player.pos');
      const diagAim = await debug(page, '__a.arts.state().aim');
      await page.keyboard.down(art.code);
      await step(art.spell === 'zoltraak' || art.spell === 'rasengan' || art.spell === 'thunder' ? 8 : 4, true);
      const during = await aim();
      if (during.aiming !== art.spell) failures.push(`${art.spell}: keydown did not enter aiming (${during.aiming})`);
      if (!during.preview || during.preview.kind !== art.kind) failures.push(`${art.spell}: preview ${during.preview?.kind} ≠ ${art.kind}`);
      if (!during.visible) failures.push(`${art.spell}: preview not visible`);
      if (art.spell === 'starfall') {
        mkdirSync('docs/shots/31', { recursive: true });
        await page.screenshot({ path: 'docs/shots/31/aim-starfall.jpg', type: 'jpeg', quality: 72 });
      }
      const before = during.lastCast?.time ?? -1;
      await page.keyboard.up(art.code);
      await step(2);
      const after = await aim();
      const cast = after.lastCast;
      if (after.aiming !== null) failures.push(`${art.spell}: still aiming after keyup`);
      if (!cast || cast.time === before || cast.id !== art.spell) {
        failures.push(`${art.spell}: no cast on keyup (last ${cast?.id})`);
      } else if (!after.last || !near(cast.x, after.last.preview.x) || !near(cast.z, after.last.preview.z)) {
        failures.push(`${art.spell}: cast (${cast.x.toFixed(2)}, ${cast.z.toFixed(2)}) ≠ preview (${after.last?.preview.x.toFixed(2)}, ${after.last?.preview.z.toFixed(2)})`);
      } else if (art.kind === 'circle' && (!near(cast.x, target.x, 0.6) || !near(cast.z, target.z, 0.6))) {
        failures.push(`${art.spell}: cast (${cast.x.toFixed(2)}, ${cast.z.toFixed(2)}) is not at the cursor (${target.x}, ${target.z})`);
        if (process.env.AIM_DIAG) console.log('diag', JSON.stringify({ during: during.preview, at: diagAt, hero: diagHero, aimPoint: diagAim }));
      } else if (during.preview && !near(cast.x, during.preview.pointX, 0.3) && art.kind !== 'self') {
        failures.push(`${art.spell}: cast drifted from the held preview`);
      }
      if (art.spell === 'breath') {
        // Leave the Tidal stance again (the same key releases it).
        await page.keyboard.press(art.code);
        await step(10);
      }
      await step(30);
    }
    if (failures.length) for (const f of failures) fail(f);
    else ok(`${ARTS.length} keyed arts: aim on keydown, cast on keyup at the preview point`);

    // ---- Zoltraak: the reach grows with the hold, the sniper runs 82 m ----------------
    await debug(page, `__a.teleport(${hero.x}, ${hero.z})`);
    await cursor(target.x, target.z);
    await step(2);
    await page.keyboard.down('Digit5');
    const reaches: number[] = [];
    let charged: AimState['preview'] = null;
    for (let i = 0; i < 100; i++) {
      await step(1);
      const s = await aim();
      if (s.preview) {
        reaches.push(s.preview.reach);
        charged = s.preview;
      }
      if (i === 40) await page.screenshot({ path: 'docs/shots/31/aim-zoltraak-charging.jpg', type: 'jpeg', quality: 72 });
    }
    await page.keyboard.up('Digit5');
    await step(2);
    const zolt = await aim();
    const monotonic = reaches.every((r, i) => i === 0 || r >= reaches[i - 1] - 1e-6);
    if (!monotonic) fail(`Zoltraak reach not monotonic: ${reaches.map((r) => r.toFixed(1)).join(' ')}`);
    else if (!charged?.charged || zolt.last?.length !== 82 || !zolt.last.charged) {
      fail(`Zoltraak did not reach the 82 m sniper (charged ${charged?.charged}, length ${zolt.last?.length})`);
    } else {
      ok(`Zoltraak reach ${reaches[0].toFixed(1)} → ${reaches[reaches.length - 1].toFixed(1)} m monotonic; sniper fired ${zolt.last.length} m`);
    }
    await step(60);

    // ---- cancel, switch, click-confirm ------------------------------------------------
    const castTime = async (): Promise<number> => (await aim()).lastCast?.time ?? -1;
    await cursor(target.x, target.z);
    let t0 = await castTime();
    await page.keyboard.down('Digit1');
    await step(2);
    const at = await cursor(target.x, target.z);
    await page.mouse.click(at!.clientX, at!.clientY, { button: 'right' });
    await page.keyboard.up('Digit1');
    await step(2);
    let s = await aim();
    if (s.aiming !== null || (await castTime()) !== t0) fail('right-click did not cancel the aim cleanly');
    else ok('right-click cancels without casting');

    t0 = await castTime();
    await page.keyboard.down('Digit1');
    await step(2);
    await page.keyboard.press('Escape');
    await page.keyboard.up('Digit1');
    await step(2);
    s = await aim();
    const panelOpen = await page.evaluate(() => Boolean(document.querySelector('.panel.open, .panel.is-open')));
    if (s.aiming !== null || (await castTime()) !== t0 || panelOpen) fail(`Esc did not cancel the aim cleanly (panel ${panelOpen})`);
    else ok('Esc cancels without casting or opening the journal');

    await page.keyboard.down('Digit1');
    await step(2);
    await page.keyboard.down('Digit3');
    await step(2);
    s = await aim();
    const switched = s.aiming === 'beam';
    await page.keyboard.up('Digit1');
    await step(1);
    const stillBeam = (await aim()).aiming === 'beam';
    await page.keyboard.up('Digit3');
    await step(2);
    s = await aim();
    if (!switched || !stillBeam || s.lastCast?.id !== 'beam') fail(`switching arts: switched ${switched}, held ${stillBeam}, cast ${s.lastCast?.id}`);
    else ok('another art switches the aim; only its key casts');
    await step(40);

    await cursor(target.x, target.z);
    await page.keyboard.down('Digit1');
    await step(2);
    const click = await cursor(target.x, target.z);
    t0 = await castTime();
    await page.mouse.click(click!.clientX, click!.clientY);
    await step(1);
    s = await aim();
    await page.keyboard.up('Digit1');
    await step(2);
    if (s.lastCast?.id !== 'starfall' || s.lastCast.time === t0 || (await castTime()) !== s.lastCast.time) {
      fail('left-click did not confirm the aim (or keyup cast again)');
    } else ok('left-click confirms the aim; the later keyup does nothing');
    await step(40);

    // Hotbar: clicking an art's slot aims; a canvas click casts at the preview.
    await debug(page, `(async () => { __a.training.reset(); __a.teleport(${hero.x}, ${hero.z}); })()`);
    await step(4);
    t0 = await castTime();
    await page.click('.spell-slot[data-spell="starfall"]');
    await step(2);
    const slotAim = (await aim()).aiming;
    const slotAt = await cursor(target.x, target.z);
    await step(2);
    await page.mouse.click(slotAt!.clientX, slotAt!.clientY);
    await step(2);
    s = await aim();
    if (slotAim !== 'starfall' || s.lastCast?.id !== 'starfall' || s.lastCast.time === t0 || !near(s.lastCast.x, s.last!.preview.x)) {
      fail(`hotbar aim: aiming ${slotAim}, cast ${s.lastCast?.id}`);
    } else ok('hotbar slot aims; a canvas click casts at the preview');
    await step(40);

    await debug(page, `__a.settings.set('controls.castMode', 'quick')`);
    t0 = await castTime();
    await page.keyboard.down('Digit1');
    await step(1);
    s = await aim();
    await page.keyboard.up('Digit1');
    await debug(page, `__a.settings.set('controls.castMode', 'skillshot')`);
    if (s.aiming !== null || s.lastCast?.id !== 'starfall' || s.lastCast.time === t0) fail('Quick cast did not fire on press');
    else ok('Quick cast fires on press (old behaviour)');
    await step(40);

    // ---- attack-move per class --------------------------------------------------------
    for (const classId of ['mage', 'warrior', 'ranger']) {
      await enterTraining(classId);
      const pos = await debug<{ x: number; z: number }>(page, '__a.state().player.pos');
      const reach = CLASS_REACH[classId];
      const dz = reach + 9;
      const [id] = await debug<number[]>(page, `__a.training.spawn('sentinel', ${pos.x}, ${pos.z - dz})`);
      // Real basic-attack cooldowns for the chase (noCooldowns would strike every frame).
      await debug(page, `(async () => { __a.training.toggle('noCooldowns', false); __a.training.resetStats(); })()`);
      await step(6, true);
      const dummy = await debug<{ x: number; y: number; z: number }>(page, `__a.state().enemies.find((e) => e.id === ${id}).pos`);
      const spot = await project(dummy.x, dummy.y + 1.2, dummy.z);
      if (!spot) {
        fail(`${classId}: dummy off screen`);
        continue;
      }
      await page.mouse.click(spot.clientX, spot.clientY);
      await step(3, true);
      const start = await aim();
      if (!start.chase.active || start.chase.target !== id) fail(`${classId}: click did not start a chase (${JSON.stringify(start.chase)})`);
      if (!start.chase.ring || !near(start.chase.reach, reach, 1e-6)) fail(`${classId}: reach ring ${start.chase.ring} r ${start.chase.reach} ≠ ${reach}`);
      if (classId === 'warrior') await page.screenshot({ path: 'docs/shots/31/chase-ring-warrior.jpg', type: 'jpeg', quality: 72 });
      let hitAt = -1;
      let distance = Infinity;
      for (let frame = 0; frame < 480; frame += 6) {
        await step(6);
        const hits = await debug<number>(page, '__a.training.stats().hits');
        if (hits > 0) {
          hitAt = frame;
          const p = await debug<{ x: number; z: number }>(page, '__a.state().player.pos');
          distance = Math.hypot(p.x - dummy.x, p.z - dummy.z);
          break;
        }
      }
      await step(120);
      const hits = await debug<number>(page, '__a.training.stats().hits');
      const after = await aim();
      if (process.env.AIM_DEBUG) console.log(classId, JSON.stringify((await debug<{ log: unknown[] }>(page, '__a.training.stats()')).log.slice(0, 4)));
      if (hitAt < 0) fail(`${classId}: never struck the dummy`);
      else if (distance > reach + 0.01) fail(`${classId}: struck from ${distance.toFixed(2)} m > reach ${reach}`);
      else if (hits < 3 || !after.chase.active) fail(`${classId}: did not keep attacking (hits ${hits}, chase ${after.chase.active})`);
      else ok(`${classId}: ring r ${reach} · walked ${dz.toFixed(1)} → ${distance.toFixed(2)} m · first hit after ${(hitAt / 60).toFixed(2)} s · ${hits} hits`);

      if (classId !== 'mage') continue;
      // Cancels, each within one frame.
      const restart = async (): Promise<boolean> => {
        await debug(page, `__a.teleport(${pos.x}, ${pos.z})`);
        await step(4, true);
        const where = await debug<{ x: number; y: number; z: number }>(page, `__a.state().enemies.find((e) => e.id === ${id}).pos`);
        const p = await project(where.x, where.y + 1.2, where.z);
        if (!p) return false;
        await page.mouse.click(p.clientX, p.clientY);
        await step(2);
        return (await aim()).chase.active;
      };
      const results: string[] = [];
      if (await restart()) {
        await page.keyboard.down('KeyW');
        await step(1);
        await page.keyboard.up('KeyW');
        const c = (await aim()).chase;
        results.push(!c.active && c.lastEnd === 'move' ? 'W ✓' : `W ✗ (${c.lastEnd})`);
      } else results.push('W: no chase');
      await step(30);
      if (await restart()) {
        await page.keyboard.press('Space');
        await step(1);
        const c = (await aim()).chase;
        results.push(!c.active && c.lastEnd === 'jump' ? 'Space ✓' : `Space ✗ (${c.lastEnd})`);
      } else results.push('Space: no chase');
      await step(60);
      if (await restart()) {
        const p = await cursor(pos.x - 3, pos.z - 4);
        await page.mouse.click(p!.clientX, p!.clientY);
        await step(1);
        const c = (await aim()).chase;
        results.push(!c.active && c.lastEnd === 'ground' ? 'ground ✓' : `ground ✗ (${c.lastEnd})`);
      } else results.push('ground: no chase');
      await step(30);
      const [other] = await debug<number[]>(page, `__a.training.spawn('sentinel', ${pos.x + 8}, ${pos.z - dz})`);
      await step(4, true);
      if (await restart()) {
        const o = await debug<{ x: number; y: number; z: number }>(page, `__a.state().enemies.find((e) => e.id === ${other}).pos`);
        const p = await project(o.x, o.y + 1.2, o.z);
        await page.mouse.click(p!.clientX, p!.clientY);
        await step(1);
        const c = (await aim()).chase;
        results.push(c.active && c.target === other ? 'other mob ✓' : `other mob ✗ (${c.target})`);
      } else results.push('other mob: no chase');
      if (results.some((r) => !r.includes('✓'))) fail(`chase cancels: ${results.join(' · ')}`);
      else ok(`chase cancels within one frame: ${results.join(' · ')}`);
    }

    if (errors.length) fail(`console errors: ${errors.join(' | ')}`);
    console.log(failed ? 'SKILLSHOT FAIL' : 'SKILLSHOT PASS');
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
