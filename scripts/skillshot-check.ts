/**
 * Skill-shot aiming + attack-move check (#31), with real key and mouse events
 * at a fixed 60 Hz step in the Training Grounds:
 *  - #54 click-cast (default): an art key arms its preview and never casts;
 *    left click casts at exactly the preview point; charge arts charge while
 *    the left button is held; self arts (Nova, Mend, Ward, Breath) fire on the key
 *  - Zoltraak's preview reach grows monotonically while held and the charged
 *    shot runs the full 82 m
 *  - right-click, Esc and the same key again cancel without casting; another
 *    key switches; release-key mode casts on keyup; Quick cast fires on press
 *  - per class: clicking an out-of-range dummy shows the reach ring with the
 *    class radius, walks into reach and strikes without further input
 *  - W, Space, a ground click and another dummy each end/redirect the chase
 *    within one frame
 *  - #96, on the ground, on the Training slab and hovering 12 m up: every travelling
 *    art's effect flies the previewed path (≤ 0.3 m), a dummy under the cursor is hit
 *    from the air, and the range is honest (1 m inside hit, 1 m past not)
 *
 *   AIM_ONLY=base,paths,acceptance,chase    # default: all
 *   AIM_PLACES=ground,slab,air,range        # parts of `acceptance`, to run side by side
 *
 *   npm run aim:check                  # previews dist/ (run `npm run build` first)
 *   SMOKE_URL=http://localhost:5173 npm run aim:check
 */
import { KEY } from './lib/keys';
import { mkdirSync } from 'node:fs';
import { launchChromium, closeBrowser, captureErrors, debug, openGame, startPreview, waitForPlaying } from './lib/harness';
import { wield } from './lib/wield';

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

const LOADOUT = ['starfall', 'nova', 'beam', 'zoltraak', 'cyclone', null, null, 'mend'];
const ARTS: Array<{ spell: string; code: string; kind: string; slot?: number }> = [
  // #215: five skills on the five skill keys (LOADOUT above), three more take the last in turn; then the buffs.
  { spell: 'starfall', code: 'KeyQ', kind: 'circle' },
  { spell: 'nova', code: 'KeyE', kind: 'self' },
  { spell: 'beam', code: 'KeyR', kind: 'line' },
  { spell: 'mend', code: KEY.buff1, kind: 'self' },
  { spell: 'zoltraak', code: KEY.skill4, kind: 'line' },
  { spell: 'cyclone', code: KEY.skill5, kind: 'line' },
  { spell: 'rasengan', code: KEY.skill5, kind: 'arrow', slot: 4 },
  { spell: 'thunder', code: KEY.skill5, kind: 'circle', slot: 4 },
  { spell: 'cloister', code: KEY.skill5, kind: 'self', slot: 4 },
  { spell: 'breath', code: KEY.buff3, kind: 'self' },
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

  const only = process.env.AIM_ONLY?.split(',');
  const runs = (section: string): boolean => !only || only.includes(section);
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
    await debug(page, '__a.builds.plain(true)');
    // A click marks and walks, a double click locks on: the mode that is a setting since #228 (`small-check` has the other).
    await debug(page, "__a.settings.set('controls.clickToMove', true)");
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
    await debug(page, '__a.builds.plain(true)');
    await enterTraining('mage');
    // #57: this check's loadout (every keyed art in reach).
    await debug(page, `${JSON.stringify(LOADOUT)}.forEach((art, slot) => __a.loadout.set(slot, art))`);
    const slotted = await debug<Array<string | null>>(page, '__a.loadout.get()');
    if (JSON.stringify(slotted.slice(0, LOADOUT.length)) !== JSON.stringify(LOADOUT)) fail(`loadout set: ${slotted.join(',')}`);
    const hero = (await debug<{ x: number; z: number }>(page, '__a.state().player.pos'));
    // The Grounds camera looks down −z from behind the hero: aim ahead of it.
    const target = { x: hero.x + 5, z: hero.z - 11 };

    if (runs('base')) {
    // ---- #54 click-cast (default): the key arms the preview, left click casts ----------
    const SELF_NOW = new Set(['nova', 'mend', 'cloister', 'breath']);
    const CHARGE = new Set(['zoltraak', 'rasengan', 'thunder']);
    const mode0 = (await aim()).mode;
    if (mode0 !== 'click') fail(`default cast mode is ${mode0}, not click`);
    const failures: string[] = [];
    for (const art of ARTS) {
      // #85: the held weapon decides: a staff for the spells, a katana for the breath.
      await wield(page, art.spell);
      if (art.slot !== undefined) await debug(page, `__a.loadout.set(${art.slot}, '${art.spell}')`);
      if (art.spell === 'breath') await debug(page, "__a.loadout.set(9, 'breath')");
      // Fresh ground each art: rubble from the last cast would move the cursor ray.
      await debug(page, `(async () => { __a.training.reset(); __a.teleport(${hero.x}, ${hero.z}); })()`);
      // Rendered frames: the reset rebuilds terrain chunks on a per-frame budget,
      // and the cursor ray needs that ground in place.
      await step(8, true);
      const at = await cursor(target.x, target.z);
      if (!at) failures.push(`${art.spell}: target off screen`);
      await step(2);
      const before = (await aim()).lastCast?.time ?? -1;
      await page.keyboard.down(art.code);
      await step(4, true);
      await page.keyboard.up(art.code);
      await step(4, true);
      const armed = await aim();
      if (SELF_NOW.has(art.spell)) {
        // Self arts with nothing to aim fire on the key.
        if (armed.aiming !== null || armed.lastCast?.id !== art.spell || armed.lastCast.time === before) failures.push(`${art.spell}: self art did not fire on the key (aiming ${armed.aiming}, last ${armed.lastCast?.id})`);
        if (art.spell === 'breath') {
          await page.keyboard.press(art.code);
          await step(10);
        }
        await step(30);
        continue;
      }
      if (armed.aiming !== art.spell) failures.push(`${art.spell}: key press did not arm the aim (${armed.aiming})`);
      if (!armed.preview || armed.preview.kind !== art.kind) failures.push(`${art.spell}: preview ${armed.preview?.kind} ≠ ${art.kind}`);
      if (!armed.visible) failures.push(`${art.spell}: preview not visible`);
      if (armed.lastCast && armed.lastCast.time !== before) failures.push(`${art.spell}: the key press cast (${armed.lastCast.id})`);
      if (art.spell === 'starfall') {
        mkdirSync('docs/shots/31', { recursive: true });
        await page.screenshot({ path: 'docs/shots/31/aim-starfall.jpg', type: 'jpeg', quality: 72 });
      }
      await page.mouse.down();
      await step(CHARGE.has(art.spell) ? 8 : 1, true);
      const held = await aim();
      if (CHARGE.has(art.spell) && (held.aiming !== art.spell || held.lastCast?.time !== armed.lastCast?.time)) failures.push(`${art.spell}: held left button should charge, not cast (aiming ${held.aiming})`);
      await page.mouse.up();
      await step(2);
      const after = await aim();
      const cast = after.lastCast;
      if (after.aiming !== null) failures.push(`${art.spell}: still aiming after the click`);
      if (!cast || cast.time === before || cast.id !== art.spell) {
        failures.push(`${art.spell}: no cast on left click (last ${cast?.id})`);
      } else if (!after.last || !near(cast.x, after.last.preview.x) || !near(cast.z, after.last.preview.z)) {
        failures.push(`${art.spell}: cast (${cast.x.toFixed(2)}, ${cast.z.toFixed(2)}) ≠ preview (${after.last?.preview.x.toFixed(2)}, ${after.last?.preview.z.toFixed(2)})`);
      } else if (art.kind === 'circle' && !CHARGE.has(art.spell) && (!near(cast.x, target.x, 0.6) || !near(cast.z, target.z, 0.6))) {
        // (A charge moves the camera a little: a held art lands where the cursor points at release.)
        failures.push(`${art.spell}: cast (${cast.x.toFixed(2)}, ${cast.z.toFixed(2)}) is not at the cursor (${target.x}, ${target.z})`);
      }
      await step(30);
    }
    if (failures.length) for (const f of failures) fail(f);
    else ok(`${ARTS.length} keyed arts (click-cast): the key arms the preview and never casts; left click casts at the preview; self arts fire on the key`);

    // ---- #97: guards go up on the key in every cast mode, with nothing to aim ----
    const unaimed: string[] = [];
    for (const [art, arm, guardKey] of [
      // #221: Parry comes with the shield, and Tower Guard is one of its skills.
      ['parry', "__a.builds.wield('longsword'), __a.builds.second('shield'), __a.loadout.set(6, 'parry')", KEY.skill7],
      ['mirror', "__a.builds.wield('staff'), __a.loadout.set(6, 'mirror')", KEY.skill7],
      ['tower', "__a.builds.wield('longsword'), __a.builds.second('shield'), __a.loadout.set(0, 'tower')", KEY.skill1],
    ] as const) {
      for (const mode of ['click', 'skillshot']) {
        await debug(page, `(__a.settings.set('controls.castMode', '${mode}'), ${arm})`);
        await step(30);
        await page.keyboard.down(guardKey);
        await step(2);
        const state = await aim();
        const up = await debug<{ id: string } | null>(page, '__a.guards.state().up');
        await page.keyboard.up(guardKey);
        if (state.aiming !== null || up?.id !== art) unaimed.push(`${art} (${mode}): aiming ${state.aiming}, up ${up?.id}`);
        await step(420);
      }
    }
    // Back as it was: each weapon's own bar, and the staff's set-up one.
    await debug(page, "(__a.settings.set('controls.castMode', 'click'), ['katana', 'longsword'].forEach((w) => (__a.builds.wield(w), __a.loadout.reset())), __a.builds.wield('staff'), __a.loadout.reset())");
    await debug(page, `${JSON.stringify(LOADOUT)}.forEach((art, slot) => __a.loadout.set(slot, art))`);
    if (unaimed.length) for (const f of unaimed) fail(f);
    else ok('Parry, Rune Mirror and Tower Guard go up on their key press in click and release-key modes, with no aim to confirm');

    // ---- Zoltraak: hold left click to charge; the reach grows, the sniper runs 82 m ----
    await wield(page, 'zoltraak');
    await debug(page, `__a.teleport(${hero.x}, ${hero.z})`);
    await cursor(target.x, target.z);
    await step(2);
    await page.keyboard.press(KEY.skill4);
    await step(2);
    await page.mouse.down();
    const reaches: number[] = [];
    let charged: AimState['preview'] = null;
    for (let i = 0; i < 100; i++) {
      await step(1);
      const st = await aim();
      if (st.preview) {
        reaches.push(st.preview.reach);
        charged = st.preview;
      }
      if (i === 40) await page.screenshot({ path: 'docs/shots/31/aim-zoltraak-charging.jpg', type: 'jpeg', quality: 72 });
    }
    await page.mouse.up();
    await step(2);
    const zolt = await aim();
    const monotonic = reaches.length > 50 && reaches.every((r, i) => i === 0 || r >= reaches[i - 1] - 1e-6);
    if (!monotonic) fail(`Zoltraak reach not monotonic: ${reaches.map((r) => r.toFixed(1)).join(' ')}`);
    else if (!charged?.charged || zolt.last?.length !== 82 || !zolt.last.charged) {
      fail(`Zoltraak did not reach the 82 m sniper (charged ${charged?.charged}, length ${zolt.last?.length})`);
    } else {
      ok(`Zoltraak (held left click) reach ${reaches[0].toFixed(1)} → ${reaches[reaches.length - 1].toFixed(1)} m monotonic; sniper fired ${zolt.last.length} m`);
    }
    await step(60);

    // ---- cancel, switch ------------------------------------------------------------------
    const castTime = async (): Promise<number> => (await aim()).lastCast?.time ?? -1;
    await cursor(target.x, target.z);
    let t0 = await castTime();
    await page.keyboard.press('KeyQ');
    await step(2);
    const at = await cursor(target.x, target.z);
    await page.mouse.click(at!.clientX, at!.clientY, { button: 'right' });
    await step(2);
    let s = await aim();
    if (s.aiming !== null || (await castTime()) !== t0) fail('right-click did not cancel the aim cleanly');
    else ok('right-click cancels without casting');

    t0 = await castTime();
    await page.keyboard.press('KeyQ');
    await step(2);
    await page.keyboard.press('Escape');
    await step(2);
    s = await aim();
    const panelOpen = await page.evaluate(() => Boolean(document.querySelector('.panel.open, .panel.is-open')));
    if (s.aiming !== null || (await castTime()) !== t0 || panelOpen) fail(`Esc did not cancel the aim cleanly (panel ${panelOpen})`);
    else ok('Esc cancels without casting or opening the journal');

    t0 = await castTime();
    await page.keyboard.press('KeyQ');
    await step(2);
    await page.keyboard.press('KeyQ');
    await step(2);
    s = await aim();
    if (s.aiming !== null || (await castTime()) !== t0) fail('the same key again did not put the aim away');
    else ok('the same key again puts the aim away');

    await page.keyboard.press('KeyQ');
    await step(2);
    await page.keyboard.press('KeyR');
    await step(2);
    s = await aim();
    const switched = s.aiming === 'beam';
    const at2 = await cursor(target.x, target.z);
    await page.mouse.click(at2!.clientX, at2!.clientY);
    await step(2);
    s = await aim();
    if (!switched || s.lastCast?.id !== 'beam') fail(`switching arts: switched ${switched}, cast ${s.lastCast?.id}`);
    else ok('another key switches the aim; the click casts the new art');
    await step(40);

    // Hotbar: clicking an art's slot aims; a canvas click casts at the preview. A right click swaps the skill (#176, pairs-check).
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

    // ---- the other cast modes ----------------------------------------------------------
    await debug(page, `__a.settings.set('controls.castMode', 'skillshot')`);
    await cursor(target.x, target.z);
    t0 = await castTime();
    await page.keyboard.down('KeyQ');
    await step(2);
    const holding = (await aim()).aiming;
    await page.keyboard.up('KeyQ');
    await step(2);
    s = await aim();
    if (holding !== 'starfall' || s.lastCast?.id !== 'starfall' || s.lastCast.time === t0) fail('release-to-cast mode: keyup did not cast');
    else ok('Release-key mode: hold to aim, keyup casts (#31 behaviour)');
    await step(40);

    await debug(page, `__a.settings.set('controls.castMode', 'quick')`);
    t0 = await castTime();
    await page.keyboard.down('KeyQ');
    await step(1);
    s = await aim();
    await page.keyboard.up('KeyQ');
    await debug(page, `__a.settings.set('controls.castMode', 'click')`);
    if (s.aiming !== null || s.lastCast?.id !== 'starfall' || s.lastCast.time === t0) fail('Quick cast did not fire on press');
    else ok('Quick cast fires on press');
    await step(40);

    }

    // ---- #56, #242: a disc lies on what it was aimed at and climbs nothing; a dash goes straight ------
    {
      mkdirSync('docs/shots/56', { recursive: true });
      interface Drape {
        lineY: number;
        endY: number;
        hero: { x: number; y: number; z: number };
        disc: Array<{ x: number; z: number; y: number; surface: number; terrain: number }>;
        strip: { x: number; z: number; y: number; terrain: number };
      }
      const drape = (): Promise<Drape | null> => debug<Drape | null>(page, '__a.aim.drape()');
      // The Training slab stands at (0, −36.5). Aim a Starfall onto its edge.
      await debug(page, `(async () => { __a.training.reset(); __a.teleport(0, -16); })()`);
      await step(10, true);
      await debug(page, `__a.camera({ x: 14, y: 16, z: -12 }, { x: 0, y: 4, z: -30 })`);
      await step(4, true);
      await cursor(0, -27);
      await step(2, true);
      await page.keyboard.press('KeyQ');
      await step(6, true);
      const d = await drape();
      await page.screenshot({ path: 'docs/shots/56/starfall-drape.jpg', type: 'jpeg', quality: 70 });
      await page.keyboard.press('Escape');
      await debug(page, '__a.clearCamera()');
      if (!d) fail('drape: no preview sample');
      else {
        // Radius 4.1: a hill's slope at most, never the slab's wall.
        const worst = Math.max(...d.disc.map((v) => Math.abs(v.y - d.endY)));
        if (worst <= 3.7) ok(`Starfall's circle beside the slab stays on the ground it was aimed at (furthest vertex ${worst.toFixed(2)} m from its middle's height)`);
        else fail(`Starfall's circle climbs: a vertex ${worst.toFixed(2)} m from its middle's height`);
      }
      const was = await debug<{ family: string; bar: Array<string | null> }>(page, '({ family: __a.builds.state().family, bar: __a.loadout.get() })');
      // Flashcut: a plank on the ground, and from a jump the diagonal the hero then really flies.
      await debug(page, `(async () => { __a.training.reset(); __a.builds.wield('katana'); __a.teleport(${hero.x}, ${hero.z}); __a.loadout.set(0, 'flashcut'); })()`);
      await step(20, true);
      for (const air of [false, true]) {
        if (air) {
          await page.keyboard.press('Space');
          await step(20, true);
        }
        await cursor(target.x, target.z);
        await step(1, true);
        await page.keyboard.press('KeyQ');
        await step(2, true);
        const from = await debug<{ x: number; y: number; z: number }>(page, '__a.state().player.pos');
        const line = (await debug<{ preview: { points: Array<[number, number, number]> } | null }>(page, '__a.aim.path()')).preview?.points ?? [];
        const [a, b] = [line[0], line[line.length - 1]];
        const bend = Math.max(...line.map(([x, y, z]) => Math.abs(y - (a[1] + ((b[1] - a[1]) * Math.hypot(x - a[0], z - a[2])) / Math.hypot(b[0] - a[0], b[2] - a[2])))));
        await page.mouse.down();
        await step(1, true);
        await page.mouse.up();
        let off = 0;
        let last = from;
        for (let i = 0; i < 60; i++) {
          await step(1);
          const at = await debug<{ x: number; y: number; z: number }>(page, '__a.state().player.pos');
          if (Math.hypot(at.x - last.x, at.z - last.z) > 0.2) {
            const d = Math.hypot(at.x - from.x, at.z - from.z) / Math.hypot(b[0] - from.x, b[2] - from.z);
            off = Math.max(off, Math.abs(at.y - (from.y + (b[1] - from.y) * Math.min(1, d))));
          }
          last = at;
        }
        const say = `Flashcut ${air ? 'from the air' : 'on the ground'}: preview from ${a[1].toFixed(2)} to ${b[1].toFixed(2)} m, bent by ${bend.toFixed(2)} m, the dash at most ${off.toFixed(2)} m off it`;
        if (bend < 0.25 && off < 0.6 && (!air || a[1] - b[1] > 0.6)) ok(say);
        else fail(say);
        await step(60);
      }
      await debug(page, `(async () => { __a.builds.wield('${was.family}'); ${JSON.stringify(was.bar)}.forEach((art, i) => __a.loadout.set(i, art)); })()`);
      await step(20);

      // Flight: take wing, rise, aim Zoltraak. #96 replaced the level strip:
      // the shot goes from the hand down to the cursor and ends on the ground there.
      await debug(page, `(async () => { __a.training.reset(); __a.teleport(${hero.x}, ${hero.z}); })()`);
      await step(10, true);
      await page.keyboard.press('KeyO');
      await page.keyboard.down('Space');
      await step(90, true);
      await page.keyboard.up('Space');
      await step(10, true);
      // A fixed eye above and behind: the ground under the cursor must be on screen.
      await debug(page, `__a.camera({ x: ${hero.x + 6}, y: 34, z: ${hero.z + 16} }, { x: ${hero.x}, y: 4, z: ${hero.z - 8} })`);
      await step(4, true);
      await cursor(target.x, target.z);
      await step(2, true);
      await page.keyboard.press(KEY.skill4);
      await step(6, true);
      const f = await debug<{ flight: { end: string; points: Array<[number, number, number]> } | null }>(page, '__a.aim.path()');
      const me = await debug<{ y: number }>(page, '__a.state().player.pos');
      await page.screenshot({ path: 'docs/shots/56/flight-line.jpg', type: 'jpeg', quality: 70 });
      await page.keyboard.press('Escape');
      await debug(page, '__a.clearCamera()');
      await page.keyboard.press('KeyO');
      await step(120);
      const line = f.flight?.points ?? [];
      if (line.length < 2) fail('flight: no preview path');
      else {
        const first = line[0];
        const last = line[line.length - 1];
        const onCursor = Math.hypot(last[0] - target.x, last[2] - target.z);
        if (first[1] - last[1] > 3 && (f.flight!.end === 'surface' || f.flight!.end === 'point') && onCursor < 1) {
          ok(`in flight the Zoltraak preview runs diagonally from the hand (y ${first[1].toFixed(1)}) to the ground at the cursor (y ${last[1].toFixed(1)}, ${onCursor.toFixed(2)} m off; hero y ${me.y.toFixed(1)})`);
        } else fail(`flight path: start y ${first[1].toFixed(2)}, end y ${last[1].toFixed(2)} (${f.flight!.end}), ${onCursor.toFixed(2)} m from the cursor`);
      }
    }

    if (runs('paths')) {
    // ---- #62: previews follow the real flight (Rasengan throw, Zoltraak tap/spam) -------
    {
      mkdirSync('docs/shots/62', { recursive: true });
      interface PathInfo {
        preview: { path: boolean; points: Array<[number, number, number]> } | null;
        flight: { end: string; length: number; points: Array<[number, number, number]> } | null;
        zoltraak: Array<{ x: number; y: number; z: number }>;
      }
      type Orb = { kind: string; x: number; y: number; z: number; u: number; from: [number, number, number]; to: [number, number, number] };
      const pathInfo = (): Promise<PathInfo> => debug<PathInfo>(page, '__a.aim.path()');
      /** Distance from a point to a polyline (3D, or ground plane when `flat`). */
      const toPolyline = (pt: [number, number, number], line: Array<[number, number, number]>, flat: boolean): number => {
        let best = Infinity;
        for (let i = 0; i + 1 < line.length; i++) {
          const a = line[i];
          const b = line[i + 1];
          const ab = [b[0] - a[0], flat ? 0 : b[1] - a[1], b[2] - a[2]];
          const ap = [pt[0] - a[0], flat ? 0 : pt[1] - a[1], pt[2] - a[2]];
          const len2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2] || 1;
          const t = Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / len2));
          const d = Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t);
          best = Math.min(best, d);
        }
        return best;
      };
      const click = async (): Promise<void> => {
        await page.mouse.down();
        await step(1, true);
        await page.mouse.up();
      };

      // Rasengan: from the hero's spot and from the Training slab's top, down to the ground.
      const throws: Array<{ name: string; setup: string; aimAt: { x: number; z: number }; cam?: string }> = [
        { name: 'flat', setup: `__a.teleport(${hero.x}, ${hero.z})`, aimAt: { x: hero.x + 4, z: hero.z - 12 } },
        { name: 'slab', setup: `__a.teleport(0, -33, 60)`, aimAt: { x: 6, z: -22 }, cam: `__a.camera({ x: 18, y: 22, z: -14 }, { x: 2, y: 6, z: -28 })` },
      ];
      for (const shot of throws) {
        await debug(page, `(async () => { __a.training.reset(); ${shot.setup}; })()`);
        await step(30, true);
        await debug(page, "__a.loadout.set(4, 'rasengan')");
        if (shot.cam) await debug(page, shot.cam);
        await step(4, true);
        await cursor(shot.aimAt.x, shot.aimAt.z);
        await step(2, true);
        await page.keyboard.press(KEY.skill5);
        await step(6, true);
        const p = await pathInfo();
        await page.screenshot({ path: `docs/shots/62/rasengan-${shot.name}-preview.jpg`, type: 'jpeg', quality: 70 });
        await click();
        const orbs: Orb[] = [];
        let shotTaken = false;
        for (let i = 0; i < 40; i++) {
          await step(1, true);
          const live = (await debug<Orb[]>(page, '__a.vfx.orbs()')).filter((o) => o.kind === 'rasengan');
          orbs.push(...live);
          if (!shotTaken && live.length && live[0].u > 0.35) {
            await page.screenshot({ path: `docs/shots/62/rasengan-${shot.name}-flight.jpg`, type: 'jpeg', quality: 70 });
            shotTaken = true;
          }
          if (orbs.length && !live.length) break;
        }
        if (shot.cam) await debug(page, '__a.clearCamera()');
        // #96: the drawn strip drapes where the throw runs low, so measure to the path it draws.
        const line = p.flight?.points ?? [];
        if (!p.preview?.path || line.length < 10) {
          fail(`rasengan ${shot.name}: preview has no flight path`);
          continue;
        }
        if (!orbs.length) {
          fail(`rasengan ${shot.name}: no orb flew`);
          continue;
        }
        const worst = Math.max(...orbs.map((o) => toPolyline([o.x, o.y, o.z], line, false)));
        const end = line[line.length - 1];
        const to = orbs[0].to;
        const landing = Math.hypot(end[0] - to[0], end[1] - to[1], end[2] - to[2]);
        const drop = line[0][1] - end[1];
        if (worst <= 0.3 && landing <= 0.3) ok(`Rasengan (${shot.name}): ${orbs.length} orb samples within ${worst.toFixed(2)} m of the preview's path, landing ${landing.toFixed(2)} m from its end (the path drops ${drop.toFixed(1)} m)`);
        else fail(`Rasengan (${shot.name}): orb off the preview by ${worst.toFixed(2)} m, landing ${landing.toFixed(2)} m off; preview start ${line[0].map((v) => v.toFixed(2))}, first orb ${[orbs[0].x, orbs[0].y, orbs[0].z].map((v) => v.toFixed(2))} u ${orbs[0].u.toFixed(2)}`);
        await step(30);
      }

      // Zoltraak: one straight line, a lone tap and quick ones; the preview shows it.
      await debug(page, `(async () => { __a.training.reset(); __a.teleport(${hero.x}, ${hero.z}); __a.training.resetStats(); })()`);
      await step(70, true);
      const zAt = { x: hero.x + 3, z: hero.z - 14 };
      await cursor(zAt.x, zAt.z);
      await step(2, true);
      const lone = async (): Promise<{ p: PathInfo; hit: PathInfo['zoltraak'] }> => {
        await page.keyboard.press(KEY.skill4);
        await step(3, true);
        const p = await pathInfo();
        await click();
        await step(24, true);
        return { p, hit: (await pathInfo()).zoltraak };
      };
      const straightness = (hit: PathInfo['zoltraak'], flat = false): number => {
        const a = hit[0];
        const b = hit[hit.length - 1];
        const line: Array<[number, number, number]> = [[a.x, a.y, a.z], [b.x, b.y, b.z]];
        return Math.max(...hit.map((q) => toPolyline([q.x, q.y, q.z], line, flat)));
      };
      const tap = await lone();
      const tapOff = straightness(tap.hit);
      // #96: every travelling art draws its path now; a lone tap's is straight.
      if (tap.p.preview?.path && tapOff <= 0.1) ok(`a lone Zoltraak tap is straight: hit path off the line by ${tapOff.toFixed(3)} m`);
      else fail(`lone tap: preview path ${tap.p.preview?.path}, hit path off the line by ${tapOff.toFixed(2)} m`);
for (let i = 0; i < 3; i++) {
        await step(12, true);
        await cursor(zAt.x, zAt.z);
        await page.keyboard.press(KEY.skill4);
        await step(3, true);
        const p = await pathInfo();
        await click();
        await step(15, true);
        const hit = (await pathInfo()).zoltraak;
        const worst = Math.max(...hit.map((q) => toPolyline([q.x, 0, q.z], p.preview?.points ?? [], true)));
        const off = straightness(hit);
        const end = hit[hit.length - 1];
        const onCursor = Math.hypot(end.x - zAt.x, end.z - zAt.z);
        if (off <= 0.05 && worst <= 0.3 && onCursor <= 0.5) ok(`quick Zoltraak ${i + 1}: straight (${off.toFixed(3)} m off the line), on the preview, ends ${onCursor.toFixed(2)} m from the cursor`);
        else fail(`quick Zoltraak ${i + 1}: ${off.toFixed(2)} m off the line, ${worst.toFixed(2)} m off the preview, ends ${onCursor.toFixed(2)} m from the cursor`);
      }
      await debug(page, '__a.training.clear()');

      // The charged sniper is always straight, even mid-spam.
      await step(4, true);
      await page.keyboard.press(KEY.skill4);
      await step(2, true);
      await page.mouse.down();
      await step(60, true);
      await page.mouse.up();
      await step(30, true);
      const charged = (await pathInfo()).zoltraak;
      // Level fire rides the terrain over 82 m (#96): straight means no bow in the ground plane.
      const chargedOff = straightness(charged, true);
      if (chargedOff <= 0.1) ok(`a charged Zoltraak flies straight (hit path off the line by ${chargedOff.toFixed(3)} m)`);
      else fail(`charged Zoltraak bows ${chargedOff.toFixed(2)} m`);
      await step(60);
    }

    }

    // ---- #96: aim in 3D: on the ground, on the slab, 12 m up -------------------------------
    if (runs('acceptance')) {
      await enterTraining('mage');
      mkdirSync('docs/shots/96', { recursive: true });
      type V3 = [number, number, number];
      interface Flight {
        flight: { end: string; length: number; points: V3[] } | null;
        effects: Array<{ kind: string; x: number; y: number; z: number }>;
        shot: { spell: string; end: string; length: number; points: V3[] } | null;
        preview: { path: boolean; points: V3[] } | null;
      }
      const flight = (): Promise<Flight> => debug<Flight>(page, '__a.aim.path()');
      const toLine = (pt: V3, line: V3[], flat = false): number => {
        let best = Infinity;
        for (let i = 0; i + 1 < line.length; i++) {
          const a = line[i];
          const ab = [line[i + 1][0] - a[0], flat ? 0 : line[i + 1][1] - a[1], line[i + 1][2] - a[2]];
          const ap = [pt[0] - a[0], flat ? 0 : pt[1] - a[1], pt[2] - a[2]];
          const t = Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / (ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1)));
          best = Math.min(best, Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t));
        }
        return best;
      };
      // art, loadout slot key, charge frames (0 = tap)
      const TRAVEL: Array<[string, number]> = [['zoltraak', 0], ['zoltraak', 100], ['beam', 0], ['rasengan', 0], ['moonfang', 60], ['cannon', 140], ['gravity', 80]];
      const places: Array<{ name: string; hero: { x: number; z: number }; dummy: { x: number; z: number }; up: 'ground' | 'slab' | 'air' }> = [
        { name: 'ground', hero: { x: 14, z: 24 }, dummy: { x: 14, z: 10 }, up: 'ground' },
        { name: 'slab', hero: { x: 0, z: -33 }, dummy: { x: 5, z: -22 }, up: 'slab' },
        { name: 'air', hero: { x: 14, z: 24 }, dummy: { x: 14, z: 10 }, up: 'air' },
      ];
      const takePlace = async (place: (typeof places)[number]): Promise<number> => {
        await debug(page, `(async () => { __a.clearCamera(); __a.training.reset(); __a.training.clear(); __a.teleport(${place.hero.x}, ${place.hero.z}${place.up === 'slab' ? ', 60' : ''}); })()`);
        await step(20, true);
        const ground = (await debug<{ y: number }>(page, '__a.state().player.pos')).y;
        if (place.up === 'air') {
          await page.keyboard.press('KeyO');
          await page.keyboard.down('Space');
          for (let i = 0; i < 80 && (await debug<{ y: number }>(page, '__a.state().player.pos')).y - ground < 12; i++) await step(5);
          await page.keyboard.up('Space');
          await step(30);
        }
        const me = await debug<{ x: number; y: number; z: number }>(page, '__a.state().player.pos');
        // A fixed eye behind and above, so ground points stay on screen.
        const dx = place.dummy.x - me.x;
        const dz = place.dummy.z - me.z;
        const d = Math.hypot(dx, dz);
        await debug(page, `__a.camera({ x: ${me.x - (dx / d) * 12 + 5}, y: ${me.y + 10}, z: ${me.z - (dz / d) * 12} }, { x: ${me.x + dx * 0.7}, y: ${me.y * 0.3}, z: ${me.z + dz * 0.7} })`);
        await step(4, true);
        return me.y;
      };
      const down = async (place: (typeof places)[number]): Promise<void> => {
        await page.keyboard.press('Escape');
        if (place.up === 'air') await page.keyboard.press('KeyO');
        await step(150);
      };

      const RANGE: Record<string, number> = { zoltraak: 28, beam: 22, purple: 34, rasengan: 17, moonfang: 60, cannon: 46, gravity: 42, dawnbringer: 30 };
      const parts = process.env.AIM_PLACES?.split(',');
      for (const place of places) {
        if (parts && !parts.includes(place.name)) continue;
        const heroY = await takePlace(place);
        for (const [spell, hold] of TRAVEL) {
          await wield(page, spell);
          await debug(page, `__a.loadout.set(0, '${spell}')`);
          await debug(page, '(async () => { __a.training.clear(); __a.training.spawn(\'sentinel\', ' + place.dummy.x + ', ' + place.dummy.z + '); __a.training.resetStats(); })()');
          await step(20, true);
          await cursor(place.dummy.x, place.dummy.z);
          await step(3, true);
          await page.keyboard.press('KeyQ');
          await step(4, true);
          if (hold) {
            await page.mouse.down();
            await step(hold, true);
          }
          if (spell === 'zoltraak') await page.screenshot({ path: `docs/shots/96/${place.name}-zoltraak-${hold ? 'charged' : 'tap'}.jpg`, type: 'jpeg', quality: 68 });
          // Read at the last moment (what the singularity drags moves under the cursor);
          // an art that isn't charged casts on the press itself.
          await step(1, true);
          const armed = await flight();
          const line = armed.flight?.points ?? [];
          if (!hold) await page.mouse.down();
          await page.mouse.up();
          const effects: V3[] = [];
          for (let i = 0; i < 50; i++) {
            await step(3);
            const live = await flight();
            for (const e of live.effects) if (e.kind === spell) effects.push([e.x, e.y, e.z]);
            const orbs = await debug<Array<{ kind: string; x: number; y: number; z: number }>>(page, '__a.vfx.orbs()');
            for (const o of orbs) if ((spell === 'rasengan' && o.kind === 'rasengan') || (spell === 'purple' && o.kind === 'void')) effects.push([o.x, o.y, o.z]);
          }
          const after = await flight();
          const hits = await debug<number>(page, `(__a.training.stats().perSpell.find((s) => s.source === '${spell}') ?? { hits: 0 }).hits`);
          const cast = after.shot?.spell === spell ? after.shot.points : [];
          const name = `${place.name} ${spell}${spell === 'zoltraak' ? (hold ? ' charged' : ' tap') : ''}`;
          if (line.length < 2 || cast.length < 2) {
            fail(`#96 ${name}: preview ${line.length} points, cast ${cast.length} (${after.shot?.spell})`);
            continue;
          }
          // The cannon keeps steering, so its live end is checked against its own flight.
          const agree = Math.max(...cast.map((q) => toLine(q, line)));
          // (The cannon melts what it touches and follows the aim: only its opening is comparable.)
          if (spell === 'cannon') effects.length = Math.min(1, effects.length);
          if (process.env.AIM_DEBUG && agree > 0.3) console.log(name, JSON.stringify([line[0], line[24], line[48]]), JSON.stringify([cast[0], cast[24], cast[48]]), armed.flight?.length, after.shot?.length);
          const flown = effects.length ? Math.max(...effects.map((q) => toLine(q, spell === 'cannon' ? cast : line))) : 0;
          const drawn = Math.max(...(armed.preview?.points ?? []).map((q) => toLine(q, line, true)));
          const fall = line[0][1] - line[line.length - 1][1];
          // The dummy from the hand: past the art's range it must not be touched.
          const body = await debug<{ x: number; y: number; z: number } | null>(page, '__a.state().enemies[0]?.pos ?? null');
          const far = body ? Math.hypot(body.x - line[0][0], body.y + 1 - line[0][1], body.z - line[0][2]) : 0;
          const range = spell === 'zoltraak' && hold ? 82 : spell === 'moonfang' && hold ? 90 : RANGE[spell];
          // (Gravity is thrown from its singularity, a falling sun and the orb have a blast; the orb's arc is longer than its throw.)
          if (far > range + 2.5 && spell !== 'gravity' && spell !== 'dawnbringer' && (spell !== 'rasengan' || far > range + 6)) {
            if (agree <= 0.3 && flown <= 0.3 && hits === 0 && (spell === 'rasengan' || after.shot!.length <= range + 0.1)) ok(`#96 ${name}: the dummy is ${far.toFixed(1)} m from the hand, past the ${range} m range: not hit (path ${after.shot!.length.toFixed(1)} m)`);
            else fail(`#96 ${name}: ${far.toFixed(1)} m is past range ${range}: hits ${hits}, path ${after.shot!.length.toFixed(1)}, cast ${agree.toFixed(2)}, effect ${flown.toFixed(2)}`);
            await step(200);
            continue;
          }
          // (In flight the singularity opens low over the ground and is thrown along it.)
          const diagonal = place.up === 'ground' || spell === 'gravity' || fall > 3;
          // (The aim point sits on a dummy that breathes: a centimetre there is several at the end of a 90 m line.)
          const near = Math.max(0.3, after.shot!.length * 0.01);
          if (agree <= near && flown <= near && drawn <= 0.3 && hits > 0 && diagonal) {
            ok(`#96 ${name}: cast ${agree.toFixed(2)} m, effect ${flown.toFixed(2)} m (${effects.length} samples), strip ${drawn.toFixed(2)} m from the path; ${hits} hit(s); falls ${fall.toFixed(1)} m over ${after.shot!.length.toFixed(1)} m`);
          } else fail(`#96 ${name}: cast ${agree.toFixed(2)}, effect ${flown.toFixed(2)}, strip ${drawn.toFixed(2)} m off; hits ${hits}; falls ${fall.toFixed(1)} m (hero y ${heroY.toFixed(1)})`);
          await step(200);
        }
        // Placed circles are reachable from here, within their true 3D range.
        // (Twin Gravity, thrown last, leaves rubble that the cursor's ray would stop at.)
        await debug(page, '(async () => { __a.training.clear(); __a.training.reset(); })()');
        await step(6, true);
        await wield(page, 'starfall');
        await debug(page, "__a.loadout.set(0, 'starfall')");
        const at = await cursor(place.dummy.x, place.dummy.z);
        await step(2, true);
        await page.keyboard.press('KeyQ');
        await step(3, true);
        const s = await aim();
        // Under the cursor, or pulled in to what 22 m of 3D range leaves at this height.
        const me = await debug<{ x: number; y: number; z: number }>(page, '__a.state().player.pos');
        const low = await debug<number>(page, `__a.terrain.heightAt(${place.dummy.x}, ${place.dummy.z})`);
        const d = Math.hypot(place.dummy.x - me.x, place.dummy.z - me.z);
        const reach = Math.min(d, Math.sqrt(Math.max(0, 22 ** 2 - (me.y - low) ** 2)));
        const want = { x: me.x + ((place.dummy.x - me.x) / d) * reach, z: me.z + ((place.dummy.z - me.z) / d) * reach };
        const off = s.preview ? Math.hypot(s.preview.pointX - want.x, s.preview.pointZ - want.z) : Infinity;
        // Rock between the eye and the ground takes the cursor (the slab's own edge): then the circle lies on it, under the pointer on screen.
        const seen = s.preview
          ? await debug<{ clientX: number; clientY: number } | null>(page, `__a.aim.project(${s.preview.pointX}, __a.physics.groundAt(${s.preview.pointX}, ${s.preview.pointZ}, ${me.y + 2}), ${s.preview.pointZ})`)
          : null;
        const apart = seen && at ? Math.hypot(seen.clientX - at.clientX, seen.clientY - at.clientY) : Infinity;
        if (off > 0.6 && place.up === 'slab' && apart <= 8) ok(`#96 ${place.name}: Starfall circle lies on the rock under the pointer (${apart.toFixed(1)} px)`);
        else if (off <= 0.6) ok(`#96 ${place.name}: Starfall circle ${reach < d - 0.1 ? `pulled in to ${reach.toFixed(1)} of ${d.toFixed(1)} m by the 3D range` : 'under the cursor'} (${off.toFixed(2)} m)`);
        else fail(`#96 ${place.name}: Starfall circle ${off.toFixed(2)} m from where it should be, ${apart.toFixed(0)} px from the pointer (hero y ${me.y.toFixed(1)}, ${d.toFixed(1)} m out)`);
        await down(place);
      }

      // Range is honest: a dummy 1 m inside is hit, 1 m past is not.
      await debug(page, '(async () => { __a.clearCamera(); __a.training.reset(); __a.training.clear(); })()');
      await step(10, true);
      for (const [spell, hold, range] of [['zoltraak', 0, 28], ['beam', 0, 22]] as const) {
        if (parts && !parts.includes('range')) break;
        await wield(page, spell);
        await debug(page, `__a.loadout.set(0, '${spell}')`);
        const got: number[] = [];
        for (const past of [-1, 1]) {
          await debug(page, `(async () => { __a.training.clear(); __a.teleport(20, 34); __a.training.spawn('sentinel', 20, ${34 - (range + past)}); })()`);
          await step(200);
          await debug(page, '__a.training.resetStats()');
          // Cursor far past the range, straight ahead: the preview stops at the range.
          await cursor(20, -10);
          await step(3, true);
          await page.keyboard.press('KeyQ');
          await step(3, true);
          await page.mouse.down();
          await step(1, true);
          await page.mouse.up();
          await step(140);
          got.push(await debug<number>(page, `(__a.training.stats().perSpell.find((s) => s.source === '${spell}') ?? { hits: 0 }).hits`));
          await step(200);
        }
        if (got[0] > 0 && got[1] === 0) ok(`#96 range ${spell} ${range} m: a dummy at ${range - 1} m is hit, at ${range + 1} m is not`);
        else fail(`#96 range ${spell} ${range} m: hits ${got[0]} at ${range - 1} m, ${got[1]} at ${range + 1} m`);
      }
    }

    // ---- attack-move per class --------------------------------------------------------
    for (const classId of runs('chase') ? ['mage', 'warrior', 'ranger'] : []) {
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
      // #103: a double click locks on and closes in (one click only marks).
      await page.mouse.dblclick(spot.clientX, spot.clientY);
      await step(3, true);
      const start = await aim();
      if (!start.chase.active || start.chase.target !== id) fail(`${classId}: double click did not start a chase (${JSON.stringify(start.chase)})`);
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
        await page.mouse.dblclick(p.clientX, p.clientY);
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
      // To the left: on the right the training panel lies over it and takes the click.
      const [other] = await debug<number[]>(page, `__a.training.spawn('sentinel', ${pos.x - 6}, ${pos.z - dz})`);
      await step(4, true);
      if (await restart()) {
        const o = await debug<{ x: number; y: number; z: number }>(page, `__a.state().enemies.find((e) => e.id === ${other}).pos`);
        const p = await project(o.x, o.y + 1.2, o.z);
        await page.mouse.dblclick(p!.clientX, p!.clientY);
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
