/**
 * Element rules check (#77), production preview, GPU, Training Grounds, fixed steps:
 *  - steam: Starfall sets a dummy and the ground alight (damage over time on the
 *    meter), a Tidal form turns both to steam that blocks sight, a gale clears it
 *  - freeze: soaked + Frost Nova holds a runner still and raises ice spikes; a
 *    heavy blow shatters it for about 1.5×; the Warden is slowed, never held
 *  - conduct: a Thunderclap on soaked targets arcs between them and charges them
 *  - wall: Bastion from the real key and mouse (a click, then a dragged line);
 *    an archer's bolt stops at it and the hero is unhurt; more bolts break a
 *    block and the next one gets through; a husk walks around the wall
 *  - clash: a Starbolt meets an archer's bolt in the air and both burst; Hollow
 *    Purple swallows one and flies on; a golem's slam is answered by a blast
 *  - hero: the Warden's slam sets the hero alight, gently
 *  - steel (#100): a Flashcut drawn through fire, water or ice carries it into the
 *    target; Falling Petal, Oath and Shield Rush break wall blocks; Reed Storm cuts
 *    an arrow; Sunder buries fire
 *  - load: 12 patches and 4 walls live; 100 casts leave GPU resources flat; ≥ 60 fps
 *  Shots → docs/shots/77/
 *
 *   npm run elements:check   (ELEMENTS_ONLY=steam,freeze,conduct,storm,gale,wildfire,wall,stone,tide,ice,clash,hero,steel,load; ELEMENTS_SHOTS=0)
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { wield } from './lib/wield';

interface V {
  x: number;
  y: number;
  z: number;
}
interface Elements {
  cells: number;
  patches: number;
  shots: Array<{ art: string; team: string; x: number; y: number; z: number; power: number }>;
  met: number;
  covers: number;
  chips: number;
  heroSlow: number;
  hero: Record<string, number>;
  reactions: Record<string, number>;
  seen: { reactions: Record<string, number>; clashes: Record<string, number>; cover: Record<string, number> };
  enemies: Array<{ id: number; kind: string; statuses: Record<string, number>; frozen: boolean; onIce: boolean }>;
}
interface Wall {
  id: number;
  kind: 'stone' | 'ice';
  x: number;
  z: number;
  standing: number;
  segments: Array<{ x: number; z: number; hp: number; rise: number; standing: boolean }>;
}
interface Stats {
  total: number;
  perSpell: Array<{ source: string; damage: number; hits: number }>;
  log: Array<{ source: string; amount: number; crit: boolean }>;
}
interface State {
  fps: number;
  player: { pos: V; hp: number; maxHp: number };
  enemies: Array<{ id: number; pos: V; hp: number }>;
}
interface Gpu {
  geometries: number;
  textures: number;
  programs: number;
  materials: number;
  objects: number;
}

const OUT = 'docs/shots/77';
const SHOTS = process.env.ELEMENTS_SHOTS !== '0';
const ONLY = process.env.ELEMENTS_ONLY?.split(',');
const want = (name: string): boolean => !ONLY || ONLY.includes(name);
let failed = false;
const ok = (m: string): void => console.log(`ok   ${m}`);
const fail = (m: string): void => {
  failed = true;
  console.log(`FAIL ${m}`);
};
const check = (pass: boolean, good: string, bad: string): void => (pass ? ok(good) : fail(bad));

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.ELEMENTS_PORT ?? 4191));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  const run = <T = unknown>(js: string): Promise<T> => debug<T>(page, js);
  const step = (n: number, render = true): Promise<unknown> => run(`__a.step(${n}${render ? '' : ', { render: false }'})`);
  const state = (): Promise<Elements> => run<Elements>('__a.elements.state()');
  const walls = (): Promise<Wall[]> => run<Wall[]>('__a.elements.cover()');
  const game = (): Promise<State> => run<State>('__a.state()');
  const statusOf = async (id: number): Promise<Record<string, number>> => (await run<Record<string, number> | null>(`__a.elements.status(${id})`)) ?? {};
  const grab = async (): Promise<Buffer> => page.screenshot({ type: 'png' });
  const shot = async (name: string): Promise<void> => {
    if (SHOTS) await sharp(await grab()).resize(1024).jpeg({ quality: 74, mozjpeg: true }).toFile(`${OUT}/${name}.jpg`);
  };
  /** Step `n` frames and keep every third as a small animation. */
  const clip = async (name: string, n: number, every = 3): Promise<void> => {
    if (!SHOTS) {
      await step(n, false);
      return;
    }
    const frames: Buffer[] = [];
    for (let i = 0; i < n; i += every) {
      await step(every);
      frames.push(await sharp(await grab()).extract({ left: 160, top: 60, width: 860, height: 560 }).resize(420).png().toBuffer());
    }
    await sharp(frames, { join: { animated: true } }).webp({ quality: 44, delay: Math.round((every * 1000) / 60), loop: 0 }).toFile(`${OUT}/${name}.webp`);
  };
  const cursor = async (x: number, z: number): Promise<void> => {
    const at = await run<{ clientX: number; clientY: number } | null>(`__a.aim.cursor(${x}, ${z})`);
    if (at) await page.mouse.move(at.clientX, at.clientY);
  };
  /** A clean floor: hero at (0, 30) facing −z, everything else gone. */
  const reset = async (god = true): Promise<void> => {
    await run(`(async () => {
      __a.builds.wield('staff');
      __a.training.clear();
      __a.training.reset();
      for (const e of __a.hollow.list()) __a.hollow.hit(e.id, 1e9, 1.2);
      __a.hollow.hold(false);
      __a.training.toggle('godMode', ${god});
      __a.training.toggle('freezeDummies', true);
      __a.teleport(0, 30);
      __a.arts.face(Math.PI);
      __a.clearCamera();
      if (__a.state().tidal > 0) __a.cast('breath');
      await __a.step(110, { render: false });
      __a.elements.clear();
      __a.training.resetStats();
      await __a.step(2);
    })()`);
  };
  const spawn = async (type: string, x: number, z: number): Promise<number> => (await run<number[]>(`__a.training.spawn('${type}', ${x}, ${z})`))[0];
  const foe = (kind: string, x: number, z: number): Promise<number> => run<number>(`__a.spawnEnemy('${kind}', ${x}, ${z})`);

  try {
    await openGame(page, url, 'play=1&training=1&seed=77&debug=1&mute=1');
    await waitForPlaying(page, { timeout: 180_000 });
    await debug(page, '__a.builds.plain(true)');
    await page.mouse.move(640, 40);
    await run(`(async () => { __a.training.panel(false); __a.training.toggle('noCooldowns', true); __a.training.toggle('infiniteFocus', true); __a.pause(); await __a.step(200, { render: false }); })()`);

    /* ---- 1. Burn → steam ------------------------------------------------ */
    if (want('steam')) {
      await reset();
      const id = await spawn('sentinel', 0, 22);
      await run(`(__a.builds.wield('staff'), __a.cast('starfall', { target: { x: 0, z: 22 } }))`);
      await step(130, false);
      await step(2);
      const lit = await statusOf(id);
      const s1 = await state();
      const dot = (await run<Stats>('__a.training.stats()')).perSpell.find((p) => p.source === 'burning');
      check(Boolean(lit.burning) && s1.patches >= 1 && (dot?.damage ?? 0) > 0, `Starfall: the dummy burns (${dot?.damage.toFixed(0)} so far on the meter), ${s1.cells} m² of ground burns`, `burn: ${JSON.stringify(lit)}, ${s1.patches} patches, meter ${JSON.stringify(dot)}`);
      await shot('burning');
      await run(`(async () => { __a.builds.wield('katana'); __a.teleport(0, 27.5); __a.aim.cursor(0, 22); __a.castTidal(0); await __a.step(14); })()`);
      const s2 = await state();
      const after = await statusOf(id);
      const blind = await run<{ here: { steam: number; burning: number } }>('__a.elements.surfaces(0, 22.5)');
      check((s2.reactions.steam ?? 0) >= 2 && !after.burning && blind.here.steam > 0.5 && blind.here.burning < 0.3, `a Tidal form turns the fire on the dummy and on the ground to steam (cloud ${blind.here.steam.toFixed(2)})`, `steam: reactions ${JSON.stringify(s2.reactions)}, dummy ${JSON.stringify(after)}, ground ${JSON.stringify(blind.here)}`);
      await step(60);
      await shot('steam');
      // (#107: Moonfang is plain light now; the katana's wind is Gale Draw.)
      await run(`__a.cast('galedraw', { target: { x: 0, z: 10 } })`);
      await step(60);
      const cleared = await run<{ here: { steam: number } }>('__a.elements.surfaces(0, 22.5)');
      check(cleared.here.steam === 0, 'Gale Draw’s wind clears the cloud', `steam left after the gale: ${cleared.here.steam}`);
      // Wind on fire.
      await reset();
      const pair = [await spawn('sentinel', 0, 22), await spawn('sentinel', 4.6, 22)];
      await run(`__a.elements.paint('solar', 0, 22, 2.5)`);
      await run(`__a.elements.status(${pair[0]}, 'burning')`);
      const cells = (await state()).cells;
      await run(`(__a.builds.wield('staff'), __a.cast('rasengan', { target: { x: 0, z: 22 }, charge: 0.2 }))`);
      await step(40);
      const s3 = await state();
      check((s3.reactions.spread ?? 0) >= 1 && s3.cells > cells && Boolean((await statusOf(pair[1])).burning), `Rasengan’s wind spreads it: ${cells} → ${s3.cells} m² and to the dummy beside it`, `spread: ${JSON.stringify(s3.reactions)}, ${cells} → ${s3.cells} m², neighbour ${JSON.stringify(await statusOf(pair[1]))}`);
      await shot('wildfire');
    }

    /* ---- 2. Soak → freeze → shatter --------------------------------------- */
    if (want('freeze')) {
      // The same Cleave on a plain dummy first.
      const blow = async (id: number): Promise<number> => {
        await run(`__a.training.resetStats()`);
        const at = (await game()).enemies.find((e) => e.id === id)!.pos;
        await run(`__a.builds.wield('katana')`);
        await run(`__a.setSeed(9)`);
        await run(`__a.cast('cleave', { path: [{ x: ${at.x - 4}, z: ${at.z} }, { x: ${at.x + 4}, z: ${at.z} }] })`);
        await step(16);
        const hit = (await run<Stats>('__a.training.stats()')).log.filter((l) => l.source === 'cleave').at(-1);
        const mult = await run<number>('__a.arts.critMultiplier()');
        return hit ? hit.amount / (hit.crit ? mult : 1) : 0;
      };
      await reset();
      const plain = await blow(await spawn('sentinel', 0, 24));
      await reset();
      const id = await spawn('runner', 0, 26);
      await run(`__a.training.toggle('freezeDummies', false)`);
      await run(`(async () => { __a.elements.paint('tide', 0, 28, 6); __a.elements.status(${id}, 'soaked'); await __a.step(4); })()`);
      await step(3);
      await shot('soaked');
      await run(`(__a.builds.wield('staff'), __a.cast('nova'))`);
      await clip('freeze', 42);
      const s1 = await state();
      const me = s1.enemies.find((e) => e.id === id)!;
      const p0 = (await game()).enemies.find((e) => e.id === id)!.pos;
      await step(50);
      const p1 = (await game()).enemies.find((e) => e.id === id)!.pos;
      const moved = Math.hypot(p1.x - p0.x, p1.z - p0.z);
      check(me.frozen && Boolean(me.statuses.frozen) && moved < 0.05, `soaked + Frost Nova holds the runner: ${(moved * 100).toFixed(1)} cm in 0.8 s`, `freeze: ${JSON.stringify(me)}, moved ${moved.toFixed(2)} m`);
      const ice = (await walls()).find((w) => w.kind === 'ice');
      check(Boolean(ice && ice.standing >= 3), `the wet ground froze and raised ${ice?.standing} ice spikes`, `spikes: ${JSON.stringify(await walls())}`);
      await run('__a.camera({ x: 7, y: 5, z: 33 }, { x: 0, y: 1, z: 26 })');
      await step(1);
      await shot('frozen');
      const shattered = await blow(id);
      const s2 = await state();
      const ratio = shattered / Math.max(1, plain);
      check((s2.reactions.shatter ?? 0) >= 1 && !s2.enemies.find((e) => e.id === id)?.frozen && ratio > 1.4 && ratio < 1.6, `a heavy blow shatters it: ${plain.toFixed(0)} → ${shattered.toFixed(0)} damage (×${ratio.toFixed(2)})`, `shatter: ${JSON.stringify(s2.reactions)}, ${plain.toFixed(0)} → ${shattered.toFixed(0)}`);
      await shot('shatter');
      // Melt: fire on the ice leaves water.
      await reset();
      await run(`(() => { __a.elements.paint('tide', 0, 22, 3); __a.elements.paint('frost', 0, 22, 3); })()`);
      const frozen = await run<{ contact: { kind: string } }>('__a.elements.surfaces(0, 22)');
      await run(`__a.cast('starfall', { target: { x: 0, z: 22 } })`);
      await step(70, false);
      const wet = await run<{ contact: { kind: string } }>('__a.elements.surfaces(0, 22)');
      check(frozen.contact.kind === 'ice' && wet.contact.kind === 'wet', 'Frost on wet ground makes ice; Starfall melts it back to water', `ground ${frozen.contact.kind} → ${wet.contact.kind}`);
      // The Warden is never held.
      await reset();
      await run('__a.hollow.hold(true)');
      const w = await foe('warden', 0, 20);
      await run(`(async () => { await __a.step(5); __a.elements.status(${w}, 'soaked'); __a.teleport(0, 24); __a.cast('nova'); await __a.step(30); })()`);
      const boss = (await state()).enemies.find((e) => e.id === w)!;
      check(!boss.frozen && Boolean(boss.statuses.frozen), 'the Warden is chilled and brittle, never held', `warden ${JSON.stringify(boss)}`);
    }

    /* ---- 3. Lightning on soaked targets ------------------------------------- */
    if (want('conduct')) {
      await reset();
      const ids = [await spawn('sentinel', 0, 21), await spawn('sentinel', 3.4, 20), await spawn('sentinel', -3.4, 20), await spawn('sentinel', 0, 9)];
      await run(`(async () => { __a.elements.paint('tide', 0, 20.5, 5.5); await __a.step(20); __a.training.resetStats(); __a.cast('thunder', { target: { x: 0, z: 21 } }); await __a.step(14); })()`);
      await shot('conduct');
      await step(20);
      const s = await state();
      const arcs = (await run<Stats>('__a.training.stats()')).perSpell.find((p) => p.source === 'reaction:conduct');
      const charged = s.enemies.filter((e) => e.statuses.charged).map((e) => e.id);
      check((s.reactions.conduct ?? 0) >= 1 && (arcs?.hits ?? 0) >= 2 && ids.slice(0, 3).every((id) => charged.includes(id)), `Thunderclap on soaked targets: ${arcs?.hits} arcs, ${arcs?.damage.toFixed(0)} damage, ${charged.length} charged`, `conduct ${JSON.stringify(s.reactions)}, arcs ${JSON.stringify(arcs)}, charged ${charged.join(',')}`);
    }

    /* ---- 4. Bastion --------------------------------------------------------- */
    if (want('wall')) {
      await reset(false);
      await run(`(() => { __a.settings.set('controls.castMode', 'click'); __a.loadout.set(0, 'bastion'); })()`);
      // Key, then a click: across the aim.
      await cursor(0, 22);
      await page.keyboard.press('KeyQ');
      await step(3);
      await shot('bastion-aim');
      await page.mouse.down();
      await step(1);
      await page.mouse.up();
      await step(40);
      let w = (await walls()).find((x) => x.kind === 'stone');
      check(Boolean(w && w.standing === 9 && Math.abs(w.x) < 0.6 && Math.abs(w.z - 22.5) < 1.2), `Q then a click raises Bastion across the aim (${w?.standing} blocks at ${w?.x.toFixed(1)}, ${w?.z.toFixed(1)})`, `bastion click: ${JSON.stringify(await walls())}`);
      await shot('bastion');
      // Key, then a drag: along the line.
      await run('__a.elements.clear()');
      await cursor(-5, 24);
      await page.keyboard.press('KeyQ');
      await step(2);
      await page.mouse.down();
      await step(1);
      await cursor(4, 19);
      await step(3);
      await page.mouse.up();
      await step(40);
      w = (await walls()).find((x) => x.kind === 'stone');
      const ends = w ? [w.segments[0], w.segments[w.segments.length - 1]].sort((a, b) => a.x - b.x) : [];
      const near = (s: { x: number; z: number } | undefined, x: number, z: number): boolean => Boolean(s && Math.hypot(s.x - x, s.z - z) < 2.4);
      check(near(ends[0], -5, 24) && near(ends[1], 4, 19), 'Q then a dragged line raises it along that line', `drawn wall ends ${JSON.stringify(ends)}`);
      await run(`__a.settings.set('controls.castMode', 'skillshot')`);

      // An archer's bolts.
      await reset(false);
      await run(`(async () => { __a.elements.cover(0, 25, 0, -1); await __a.step(30); })()`);
      const archer = await foe('archer', 0, 19);
      await step(10, false);
      const hp0 = (await game()).player.hp;
      const loose = async (limit = 200): Promise<void> => {
        await run(`__a.hollow.force(${archer}, 'windup')`);
        for (let i = 0; i < limit; i += 2) {
          await step(2, false);
          const s = await run<{ arrows: number }>('__a.hollow.fx()');
          if (s.arrows > 0) return;
        }
      };
      await loose();
      await step(8);
      await shot('bolt-stopped');
      await step(30, false);
      const s1 = await state();
      const hp1 = (await game()).player.hp;
      const struck = (await walls())[0]?.segments.filter((s) => s.standing && s.hp < 6).length ?? 0;
      check((s1.seen.clashes.blocked ?? 0) >= 1 && struck >= 1 && hp1 >= hp0 - 1, `an archer’s bolt stops at the wall (${struck} block chipped, hero ${hp1.toFixed(0)}/${hp0.toFixed(0)})`, `bolt: ${JSON.stringify(s1.seen.clashes)}, chipped ${struck}, hero ${hp0} → ${hp1}`);
      let bolts = 1;
      while (((await walls())[0]?.standing ?? 0) === 9 && bolts < 14) {
        await loose();
        await step(36, false);
        bolts++;
      }
      const broken = (await walls())[0]?.standing ?? 0;
      const pieces = await run<number>('__a.slices.pieces().length');
      await step(1);
      check(broken === 8 && pieces >= 3, `${bolts} bolts break one block into ${pieces} pieces`, `wall after ${bolts} bolts: ${broken} standing, ${pieces} pieces`);
      await step(45);
      await shot('wall-broken');
      // Through the gap.
      const hp2 = (await game()).player.hp;
      for (let i = 0; i < 4 && (await game()).player.hp >= hp2; i++) {
        await run('__a.teleport(0, 30)');
        await loose();
        await step(40, false);
      }
      const hp3 = (await game()).player.hp;
      check(hp3 < hp2, `the next one gets through the gap (hero ${hp2.toFixed(0)} → ${hp3.toFixed(0)})`, `no bolt got through the gap (hero ${hp2} → ${hp3})`);

      // A melee Hollow goes around.
      await reset();
      await run(`(async () => { __a.elements.cover(0, 25, 0, -1); await __a.step(30); })()`);
      const husk = await foe('husk', 0.4, 20);
      let best = 99;
      let through = false;
      let t = 0;
      for (; t < 480 && best > 2.4; t += 6) {
        await step(6, false);
        const e = (await game()).enemies.find((x) => x.id === husk);
        if (!e) break;
        best = Math.min(best, Math.hypot(e.pos.x, e.pos.z - 30));
        // Inside the wall's own span and thickness?
        if (Math.abs(e.pos.x) < 5.5 && Math.abs(e.pos.z - (25 + (1.8 * e.pos.x * e.pos.x) / 39.7)) < 0.35) through = true;
      }
      check(best <= 2.6 && !through, `a husk walks around the wall and reaches the hero in ${(t / 60).toFixed(1)} s`, `husk: nearest ${best.toFixed(1)} m after ${(t / 60).toFixed(1)} s, through the wall: ${through}`);
    }

    /* ---- 4b. The Stone set (#101) -------------------------------------------- */
    if (want('stone')) {
      interface Stone { last: { id: string; hits: number; edge: string | null; blocks: number; special: boolean } | null; rocks: unknown[] }
      const stone = (): Promise<Stone> => run<Stone>('__a.stone.state()');
      const stand = (): Promise<unknown> => run(`(() => { __a.builds.wield('staff'); __a.teleport(0, 30); __a.arts.face(Math.PI); })()`);
      await reset();
      await stand();
      await spawn('sentinel', 0, 22);
      await step(4);
      await run(`__a.cast('upheaval', { target: { x: 0, z: 22 } })`);
      await step(20);
      const early = (await stone()).last?.id === 'upheaval';
      await step(60);
      let s = await stone();
      check(!early && s.last?.hits === 1 && s.last.blocks === 1, 'Upheaval bulges first, then a pillar throws up who stands on it', JSON.stringify(s.last));
      await shot('upheaval');
      // Ridden: up with it, and down again when it crumbles.
      await reset();
      await stand();
      await step(4);
      const y0 = (await game()).player.pos.y;
      await run(`__a.cast('upheaval', { target: { x: 0, z: 30 } })`);
      await step(100);
      const y1 = (await game()).player.pos.y;
      await step(60 * 24, false);
      const y2 = (await game()).player.pos.y;
      check((await stone()).last?.special === true && y1 - y0 > 2.6 && Math.abs(y2 - y0) < 0.4, `under the hero's own feet it carries them up ${(y1 - y0).toFixed(1)} m, and they stand on the ground again once it has crumbled`, `y ${y0.toFixed(2)} → ${y1.toFixed(2)} → ${y2.toFixed(2)}`);
      // Under a wall.
      await reset();
      await stand();
      await run('(async () => { __a.elements.cover(0, 22, 0, -1); await __a.step(40); })()');
      await run(`__a.cast('upheaval', { target: { x: 0, z: 22 } })`);
      await step(90);
      s = await stone();
      check((s.last?.blocks ?? 0) >= 3 && (await walls()).length === 1, `under a wall it lifts the wall (${s.last?.blocks} blocks)`, JSON.stringify(s.last));
      // Boulder: plain, over fire, over water, out of a wall.
      const thrown = async (setup: string): Promise<Stone> => {
        await reset();
        await stand();
        await spawn('sentinel', 0, 17);
        await run(`(async () => { ${setup}; await __a.step(50); })()`);
        await run(`__a.cast('boulder', { target: { x: 0, z: 17 } })`);
        await step(110);
        return stone();
      };
      const plain = await thrown('0');
      check(plain.last?.hits === 1 && plain.last.edge === null && !plain.last.special && plain.rocks.length === 0, 'Boulder is torn out of the ground, flies and strikes', JSON.stringify(plain.last));
      const hot = await thrown(`__a.elements.paint('solar', 0, 21.4, 2.4)`);
      check(hot.last?.hits === 1 && hot.last.edge === 'solar', 'over fire it lands burning', JSON.stringify(hot.last));
      const wet = await thrown(`__a.elements.paint('tide', 0, 21.4, 2.4)`);
      check(wet.last?.edge === 'tide', 'over water it lands soaked', JSON.stringify(wet.last));
      const block = await thrown('__a.elements.cover(0, 27, 0, -1)');
      check(block.last?.special === true && block.last.hits === 1 && (await walls())[0]?.standing === 8, 'beside a wall a block of the wall is thrown instead', `${JSON.stringify(block.last)}, ${(await walls())[0]?.standing} standing`);
    }

    /* ---- 4c. Storm, Gale and Solar magic (#101) ------------------------------ */
    interface Tempest {
      last: { id: string; hits: number; count: number; loads: string[]; shocked: boolean; spout: boolean; grounded: boolean } | null;
      clouds: unknown[];
      columns: Array<{ kind: string; load: string; x: number; z: number }>;
      fires: Array<{ area: number; wind: number }>;
    }
    const tempest = (): Promise<Tempest> => run<Tempest>('__a.tempest.state()');
    const throwIt = (id: string, x: number, z: number): Promise<unknown> => run(`__a.cast('${id}', { target: { x: ${x}, z: ${z} } })`);
    const enemyAt = async (id: number): Promise<V | null> => (await game()).enemies.find((e) => e.id === id)?.pos ?? null;
    if (want('storm')) {
      const row: Array<[number, number]> = [[0, 22], [5, 21], [9.5, 20], [14, 19], [18.5, 18]];
      await reset();
      for (const [x, z] of row) await spawn('sentinel', x, z);
      await throwIt('chainbolt', 0, 22);
      await step(70);
      let s = await tempest();
      check(s.last?.count === 4 && !s.last.shocked, 'Chain Lightning leaps along a dry row to four targets and stops', JSON.stringify(s.last));
      await reset();
      for (const [x, z] of [...row, [23, 17] as [number, number]]) await spawn('sentinel', x, z);
      await run(`(async () => { for (let i = 0; i < 6; i++) __a.elements.paint('tide', i * 4.6, 22 - i, 3.2); await __a.step(20); __a.training.resetStats(); })()`);
      await throwIt('chainbolt', 0, 22);
      await step(34);
      await shot('chain-pool');
      await step(40);
      s = await tempest();
      const pool = (await run<Stats>('__a.training.stats()')).perSpell.find((p) => p.source === 'reaction:shock');
      check((s.last?.count ?? 0) === 6 && Boolean(s.last?.shocked) && (pool?.hits ?? 0) >= 5, `over water it reaches all six, and the whole pool shocks ${pool?.hits} of them`, `${JSON.stringify(s.last)}, pool ${JSON.stringify(pool)}`);
      await reset();
      await spawn('sentinel', 0, 20);
      await run('(async () => { __a.elements.cover(0, 25, 0, -1); await __a.step(50); })()');
      await throwIt('chainbolt', 0, 20);
      await step(50);
      s = await tempest();
      check(Boolean(s.last?.grounded) && s.last?.hits === 0, 'a raised wall in the way takes the bolt', JSON.stringify(s.last));

      await reset();
      const still = await spawn('sentinel', 2.6, 21);
      await throwIt('stormcloud', 0, 20);
      await step(60 * 4);
      s = await tempest();
      const spared = (await run<Stats>('__a.training.stats()')).total;
      check(s.last?.count === 1 && spared === 0, 'Storm Cloud: one strike at its middle, then who stands still is spared', `${JSON.stringify(s.last)}, damage ${spared}`);
      await run(`__a.elements.status(${still}, 'soaked')`);
      await step(120);
      s = await tempest();
      check((s.last?.hits ?? 0) >= 1, 'soaked, even one who stands still draws it', JSON.stringify(s.last));
      await reset();
      await run(`__a.training.toggle('freezeDummies', false)`);
      // Out of step: they start their rounds of 9.4 s a third apart. In step they were all under it or all away from
      // it, and whether it struck three times or five was chance.
      for (const x of [-5, 0.5, 5]) {
        await spawn('runner', x, 20 - Math.abs(x) * 0.6);
        await step(188, false);
      }
      await throwIt('stormcloud', 0, 20);
      await step(100);
      await shot('storm-cloud');
      await step(60 * 5);
      s = await tempest();
      check((s.last?.hits ?? 0) >= 4 && s.clouds.length <= 1, `those who run under it are struck again and again (${s.last?.hits} of ${s.last?.count} strikes)`, JSON.stringify(s.last));
      await step(140, false);
      check((await tempest()).clouds.length === 0, 'and it is gone after 7 s', 'the cloud stays');
      // Over a waterspout.
      await reset();
      await run(`__a.elements.paint('tide', 0, 23, 3.5)`);
      await throwIt('stormcloud', 0, 19);
      await step(40);
      await throwIt('cyclone', 0, 12);
      await step(170);
      s = await tempest();
      const c = await run<{ reactions: Record<string, number> }>('__a.elements.state()');
      check((c.reactions.waterspout ?? 0) >= 1 && (c.reactions.shock ?? 0) >= 1, 'over a waterspout it strikes the spout, and the water it stands in shocks', JSON.stringify(c.reactions));
    }

    if (want('gale')) {
      await reset();
      const pulled = await spawn('striker', 2.8, 22);
      const golem = await spawn('colossus', -2.8, 20);
      const g0 = await enemyAt(golem);
      await throwIt('cyclone', 0, 12);
      await step(150);
      await shot('cyclone-dust');
      let s = await tempest();
      const p1 = await enemyAt(pulled);
      const g1 = await enemyAt(golem);
      check(Boolean(p1 && Math.abs(p1.x) < 2 && s.last && s.last.hits >= 3 && s.last.loads[0] === 'dust'), `Cyclone drags a Striker into its middle (2.8 → ${p1 ? Math.abs(p1.x).toFixed(1) : '?'} m off its line) and takes up dust from the bare floor`, `${JSON.stringify(s.last)} at ${JSON.stringify(p1)}`);
      check(Boolean(g0 && g1 && Math.hypot(g1.x - g0.x, g1.z - g0.z) < 1.6), 'a Colossus barely moves', `${JSON.stringify(g0)} → ${JSON.stringify(g1)}`);
      for (const [paint, load, reaction, status] of [['solar', 'fire', 'firestorm', 'burning'], ['tide', 'water', 'waterspout', 'soaked']] as const) {
        await reset();
        const id = await spawn('striker', 0.6, 17);
        await run(`__a.elements.paint('${paint}', 0, 23.5, 2.2)`);
        await throwIt('cyclone', 0, 12);
        await step(150);
        await shot(`cyclone-${load}`);
        await step(50);
        s = await tempest();
        const st = await statusOf(id);
        const c = await state();
        check(Boolean(s.last?.loads.includes(load)) && (c.reactions[reaction] ?? 0) >= 1 && Boolean(st[status]), `over ${paint} it becomes a ${reaction}: who it holds is ${status}`, `${JSON.stringify(s.last)}, ${JSON.stringify(st)}`);
      }
      await reset();
      await run('(async () => { __a.elements.cover(0, 22, 0, -1); await __a.step(50); })()');
      await throwIt('cyclone', 0, 12);
      await step(170, false);
      s = await tempest();
      check(Boolean(s.last?.grounded) && s.columns.length === 0, 'a raised wall ends it', JSON.stringify(s));
      // Steam.
      await reset();
      await run(`(async () => { __a.elements.paint('solar', 0, 22, 3); await __a.step(12); __a.elements.paint('tide', 0, 22, 3.2); await __a.step(30); })()`);
      const cloud = await run<{ here: { steam: number } }>('__a.elements.surfaces(0, 22)');
      await throwIt('cyclone', 0, 12);
      await step(150);
      const gone = await run<{ here: { steam: number } }>('__a.elements.surfaces(0, 22)');
      check(cloud.here.steam > 0.5 && gone.here.steam === 0, 'it carries steam away', `steam ${cloud.here.steam} → ${gone.here.steam}`);

      // Arrows, through a standing Updraft; then the hero and an enemy in one.
      await reset(false);
      const archer = await foe('archer', 0, 16);
      await step(10, false);
      const hp0 = (await game()).player.hp;
      await throwIt('updraft', 0, 24);
      await step(50, false);
      for (let i = 0; i < 2; i++) {
        await run(`__a.hollow.force(${archer}, 'windup')`);
        await step(75);
        if (i === 0) await shot('updraft-arrow');
      }
      s = await tempest();
      const hp1 = (await game()).player.hp;
      check((s.last?.count ?? 0) >= 1 && hp1 >= hp0, `Updraft takes ${s.last?.count} arrow(s) out of the air, the hero is unhurt`, `${JSON.stringify(s.last)}, hero ${hp0} → ${hp1}`);
      await reset();
      const thrown = await spawn('striker', 0.5, 22);
      await throwIt('updraft', 0, 22);
      let top = 0;
      for (let i = 0; i < 20; i++) {
        await step(6);
        top = Math.max(top, (await enemyAt(thrown))?.y ?? 0);
        if (i === 9) await shot('updraft');
      }
      const floor = await run<number>('__a.terrain.heightAt(0, 22)');
      await step(80);
      const down = (await enemyAt(thrown))?.y ?? 9;
      s = await tempest();
      check(top - floor > 2.6 && down - floor < 0.3 && (s.last?.hits ?? 0) >= 2, `a Striker goes up ${(top - floor).toFixed(1)} m, is dropped and hurt by the fall`, `top ${(top - floor).toFixed(2)}, down ${(down - floor).toFixed(2)}, ${JSON.stringify(s.last)}`);
      await reset();
      await throwIt('updraft', 0, 30);
      await step(170);
      const y1 = (await game()).player.pos.y - floor;
      await step(300, false);
      const y2 = (await game()).player.pos.y - floor;
      check(y1 > 7 && Math.abs(y2) < 0.2, `at the hero's own feet it carries them ${y1.toFixed(1)} m up, and lets them down after`, `${y1.toFixed(2)} → ${y2.toFixed(2)}`);
    }

    if (want('wildfire')) {
      // The grass round the floor: the hero on it, looking along it.
      const meadow = (): Promise<unknown> => run(`(async () => { __a.teleport(-16, 54); __a.arts.face(Math.PI / 2); await __a.step(20); })()`);
      await reset();
      await throwIt('wildfire', 0, 20);
      await step(200, false);
      const bare = (await tempest()).last?.count ?? 99;
      await reset();
      await meadow();
      await spawn('sentinel', -8, 54);
      await throwIt('wildfire', -8, 54);
      await step(60);
      const a0 = (await tempest()).fires[0]?.area ?? 0;
      await step(240);
      await shot('wildfire-spreads');
      const s = await tempest();
      const a1 = s.last?.count ?? 0;
      check(bare <= 17 && a1 > a0 + 12 && s.last?.hits === 1, `Wildfire stays where it landed on the bare floor (${bare} m²), on grass it goes on by itself (${a0} → ${a1} m² in 4 s)`, `bare ${bare}, ${a0} → ${a1}, ${JSON.stringify(s.last)}`);
      await step(60 * 14, false);
      const over = await tempest();
      check((over.last?.count ?? 999) <= 130 && over.fires.length === 0, `it ends by itself, after ${over.last?.count} m²`, JSON.stringify(over));
      const reachOf = async (wind: string | null): Promise<number> => {
        await reset();
        await meadow();
        await throwIt('wildfire', -9, 54);
        await step(50);
        if (wind) await throwIt(wind, 6, 54);
        // The furthest the front ever gets downwind, anywhere across its width: it wanders, and burns out behind.
        let far = -9;
        for (let t = 0; t < 8; t++) {
          await step(24);
          far = Math.max(far, await run<number>(`(() => { for (let x = 18; x > -9; x--) for (let z = 46; z <= 62; z++) if (__a.elements.surfaces(x, z).here.burning > 0.3) return x; return -9; })()`));
        }
        if (wind) await shot(`wildfire-${wind}`);
        return far;
      };
      const calm = await reachOf(null);
      const blown = await reachOf('cyclone');
      const orb = await reachOf('rasengan');
      check(blown >= calm + 3 && orb > calm + 1, `wind drives it: calm it reaches x ${calm}, before a Cyclone ${blown}, after a Rasengan ${orb}`, `calm ${calm}, cyclone ${blown}, rasengan ${orb}`);
      await reset();
      await meadow();
      await run(`(async () => { for (let z = 48; z < 61; z += 1.5) __a.elements.paint('tide', -4, z, 1.8); await __a.step(10); })()`);
      await throwIt('wildfire', -9, 54);
      await step(300, false);
      let past = 0;
      for (let x = -1; x < 6; x++) if ((await run<{ here: { burning: number } }>(`__a.elements.surfaces(${x}, 54)`)).here.burning > 0.3) past++;
      check(past === 0, 'a strip of wet ground stops it', `${past} m burn past the water`);
    }

    /* ---- 4d. Tide and Frost magic (#101) -------------------------------------- */
    interface Waters { last: { id: string; hits: number; held: number; stopped: number; melted: number; burst: number; end: string | null } | null; waves: Array<{ d: number; running: number; carried: number }>; prisons: Array<{ phase: string; enemy: number | null; height: number }>; rains: number; spears: string[]; sliding: boolean }
    const waters = (): Promise<Waters> => run<Waters>('__a.waters.state()');
    const place = async (art: string, x: number, z: number, frames: number, charge = 0): Promise<void> => {
      await run(`__a.cast('${art}', { target: { x: ${x}, z: ${z} }, charge: ${charge} })`);
      await step(frames);
    };
    const at = async (id: number): Promise<V> => (await game()).enemies.find((e) => e.id === id)!.pos;
    const melee = async (family = 'staff'): Promise<void> => {
      await reset();
      await run(`(() => { __a.builds.wield('${family}'); __a.teleport(0, 30); __a.arts.face(Math.PI); })()`);
    };
    if (want('tide')) {
      await melee();
      const a = (await spawn('striker', 0.6, 22))!;
      const giant = (await spawn('colossus', -2, 20))!;
      await run(`__a.elements.paint('solar', 0, 25, 2)`);
      const [z0, g0] = [(await at(a)).z, (await at(giant)).z];
      const steam0 = (await state()).reactions.steam ?? 0;
      await place('riptide', 0, 14, 40);
      const early = (await waters()).last;
      await step(130);
      const w = (await waters()).last;
      check(early?.hits === 0 && w?.held === 1 && z0 - (await at(a)).z > 7 && g0 - (await at(giant)).z < 3, `Riptide stands up first, then carries one ${(z0 - (await at(a)).z).toFixed(1)} m; a Colossus stays`, JSON.stringify({ early, w, z0, z1: (await at(a)).z, g0, g1: (await at(giant)).z }));
      check(((await state()).reactions.steam ?? 0) > steam0, 'it puts out the fire on its way');
      await shot('riptide');
      await melee();
      await run('(async () => { __a.elements.cover(0, 21, 0, 1); await __a.step(40); })()');
      const behind = (await spawn('sentinel', 0, 17))!;
      await place('riptide', 0, 14, 170);
      const s = (await waters()).last;
      check(s?.stopped === 9 && s.hits === 0 && Object.keys(await statusOf(behind)).length === 0, 'a wall of stone across it stops all of it', JSON.stringify(s));
      await melee();
      await run(`__a.cast('upheaval', { target: { x: 0, z: 22 } })`);
      await step(80);
      await place('riptide', 0, 14, 170);
      const split = (await waters()).last;
      check(Boolean(split && split.stopped > 0 && split.stopped < 7), `a pillar only splits it (${split?.stopped} of 9 strips)`, JSON.stringify(split));

      // Water Prison: held, then each way out.
      const hold = async (): Promise<number> => {
        await melee();
        const id = (await spawn('striker', 0, 23))!;
        await place('waterprison', 0, 23, 80);
        return id;
      };
      await hold();
      const h = (await waters()).prisons[0];
      check(h?.phase === 'hold' && h.height > 0.7, `Water Prison holds one ${h?.height.toFixed(2)} m off the ground`, JSON.stringify(await waters()));
      await shot('water-prison');
      await step(200);
      const time = (await waters()).last;
      check(time?.end === 'time' && (await waters()).prisons.length === 0, 'it lets go by itself', JSON.stringify(time));
      await hold();
      await place('boulder', 0, 23, 110);
      const struck = (await waters()).last;
      check(struck?.end === 'struck', 'a strong blow bursts it', JSON.stringify(struck));
      await hold();
      await place('thunder', 0, 23, 60, 0.2);
      const storm = (await waters()).last;
      check(storm?.end === 'storm', 'lightning ends it', JSON.stringify(storm));
      await hold();
      await place('icespears', 0, 23, 45);
      const mid = (await waters()).prisons[0]?.phase;
      await step(140);
      const ice = (await waters()).last;
      check(mid === 'ice' && ice?.id === 'icespears', 'cold turns it to ice first', JSON.stringify({ mid, ice }));
      check((await waters()).prisons.length === 0, 'and the ice falls and shatters');
      await melee();
      await spawn('colossus', 0, 23);
      await place('waterprison', 0, 23, 80);
      check((await waters()).prisons.length === 0 && (await waters()).last?.held === 0, 'a Colossus is too heavy for it');

      // Rainfall: soaks, douses, and the pool takes lightning and cold.
      await melee();
      const ids = [(await spawn('sentinel', -4, 22))!, (await spawn('sentinel', 4, 22))!, (await spawn('sentinel', 0, 25))!];
      await run(`__a.elements.paint('solar', 0, 21, 2)`);
      const s0 = (await state()).reactions.steam ?? 0;
      await place('rainfall', 0, 22, 150);
      const soaked = await Promise.all(ids.map(statusOf));
      check(soaked.every((x) => x.soaked > 0) && ((await state()).reactions.steam ?? 0) > s0, 'Rainfall soaks everyone under it and puts the fire out', JSON.stringify(soaked));
      await shot('rainfall');
      await place('thunder', 0, 25, 40, 0.2);
      const charged = await Promise.all(ids.map(statusOf));
      check(charged.every((x) => x.charged > 0), 'lightning at one end shocks everyone in the pool', JSON.stringify(charged));
      await place('icespears', 0, 21, 120);
      const caught = (await state()).enemies.filter((e) => e.frozen).length;
      check(caught >= 2, `cold freezes the whole pool: ${caught} of 3 are caught in it`, `${caught} frozen`);
    }
    if (want('ice')) {
      await melee();
      const id = (await spawn('sentinel', 0, 20))!;
      await place('icespears', 0, 20, 25);
      const forming = await waters();
      check(forming.last?.hits === 0 && forming.spears.length === 5, 'Ice Spears form before they are thrown', JSON.stringify(forming));
      await step(110);
      const v = await waters();
      check(v.last?.hits === 5 && ((await statusOf(id)).chilled ?? 0) > 0, 'all five strike and chill', JSON.stringify({ last: v.last, status: await statusOf(id) }));
      await melee();
      const wet = (await spawn('sentinel', 0, 20))!;
      await run(`__a.elements.paint('tide', 0, 20, 2)`);
      await step(20);
      await place('icespears', 0, 20, 70);
      check(((await statusOf(wet)).frozen ?? 0) > 0, 'someone soaked is frozen solid', JSON.stringify(await statusOf(wet)));
      await melee();
      await run('(async () => { __a.elements.cover(0, 24, 0, 1); await __a.step(40); })()');
      const safe = (await spawn('sentinel', 0, 20))!;
      await place('icespears', 0, 20, 110);
      check((await waters()).last?.hits === 0 && !(await statusOf(safe)).chilled, 'a wall of stone stops them', JSON.stringify((await waters()).last));

      // Frostbreak: chills who is dry, freezes who is soaked; the second cast bursts it and shatters them; stone ends it.
      await melee();
      await run(`(() => { __a.training.toggle('noCooldowns', false); __a.settings.set('controls.castMode', 'click'); })()`);
      const [plain, wetOne] = [(await spawn('sentinel', -1, 22))!, (await spawn('sentinel', 0.6, 18))!];
      await run(`__a.elements.paint('tide', 0.6, 18, 1.6)`);
      await step(20);
      await place('frostbreak', 0, 18, 45);
      const [d1, s1, row] = [await statusOf(plain), await statusOf(wetOne), await waters()];
      check((d1.chilled ?? 0) > 0 && !d1.frozen && (s1.frozen ?? 0) > 0 && row.last?.hits === 2, 'Frostbreak chills who is dry and freezes who is soaked', JSON.stringify({ d1, s1, row: row.last }));
      await shot('frostbreak');
      const shattered = (await state()).reactions.shatter ?? 0;
      await place('frostbreak', 0, 18, 8);
      await shot('frostbreak-burst');
      await step(30);
      check(((await state()).reactions.shatter ?? 0) > shattered && !(await statusOf(wetOne)).frozen && (await waters()).last?.hits === 4, 'cast again, the ice bursts and shatters who is frozen in it', JSON.stringify((await waters()).last));
      check((await run<number>(`__a.state().cooldowns.frostbreak`)) > 5, 'then it rests');
      await melee();
      await run('(async () => { __a.elements.cover(0, 24, 0, 1); await __a.step(40); })()');
      await spawn('sentinel', 0, 20);
      await place('frostbreak', 0, 18, 45);
      check((await waters()).last?.hits === 0, 'a wall of stone ends it', JSON.stringify((await waters()).last));

      const raise = async (z: number): Promise<void> => {
        await melee();
        await place('glacier', 0, z, 80);
      };
      await raise(22);
      const g = (await walls())[0];
      check(g?.kind === 'ice' && g.standing === 9, `Glacier stands, ${g?.standing} blocks of ice`, JSON.stringify(g));
      await shot('glacier');
      const run0 = async (x: number, z: number, y?: number): Promise<{ sliding: boolean; far: number }> => {
        await run(`(() => { __a.teleport(${x}, ${z}${y === undefined ? '' : `, ${y}`}); __a.arts.face(Math.PI / 2); __a.clearCamera(); })()`);
        await step(40);
        await page.keyboard.down('d');
        await step(35);
        await page.keyboard.up('d');
        const p = (await game()).player.pos;
        const { sliding } = await waters();
        await step(40);
        const q = (await game()).player.pos;
        return { sliding, far: Math.hypot(q.x - p.x, q.z - p.z) };
      };
      const dry = await run0(-4, 34);
      const foot = await run0(-4.4, 23.9);
      const top = await run0(-4.4, 22, 20);
      check(!dry.sliding && foot.sliding && foot.far > dry.far + 1, `along its foot the hero slides on for ${foot.far.toFixed(1)} m (${dry.far.toFixed(1)} on dry ground)`, JSON.stringify({ dry, foot }));
      check(top.sliding, 'and so along its top', JSON.stringify(top));
      // As tall as the Bastion: one jump does not reach the top, a double jump does.
      const jumpAt = async (twice: boolean): Promise<number> => {
        await run(`(() => { __a.teleport(0, 25.4); __a.arts.face(Math.PI); __a.clearCamera(); })()`);
        await step(40);
        const y0 = (await game()).player.pos.y;
        await page.keyboard.down('w');
        await page.keyboard.down('Space');
        await step(20);
        await page.keyboard.up('Space');
        await step(2);
        if (twice) {
          await page.keyboard.down('Space');
          await step(2);
        }
        let most = 0;
        for (let i = 0; i < 40; i++) {
          await step(2);
          most = Math.max(most, (await game()).player.pos.y - y0);
        }
        await page.keyboard.up('Space');
        await page.keyboard.up('w');
        await step(30);
        return most;
      };
      const once = await jumpAt(false);
      const twice = await jumpAt(true);
      check(once < 2 && twice > 3.3, `a double jump gets up on it (${twice.toFixed(1)} m; one jump ${once.toFixed(1)} m)`, JSON.stringify({ once, twice }));
      await raise(20);
      await place('starfall', 0, 20, 150);
      const melted = (await waters()).last;
      check((melted?.melted ?? 0) >= 2 && ((await walls())[0]?.standing ?? 0) < 9, `fire melts it (${melted?.melted} blocks)`, JSON.stringify(melted));
      await raise(23);
      const near = (await spawn('sentinel', 0, 18.5))!;
      await place('boulder', 0, 22, 120);
      const burst = (await waters()).last;
      check((burst?.burst ?? 0) >= 1 && ((await statusOf(near)).chilled ?? 0) > 0, `a Boulder bursts ${burst?.burst} blocks and the shards chill who stands behind`, JSON.stringify({ burst, s: await statusOf(near) }));
      await melee();
      await place('glacier', 0, 26.4, 80);
      await run(`(() => { __a.builds.wield('longsword'); __a.arts.face(Math.PI); })()`);
      await run(`__a.cast('stonebreaker', { target: { x: 0, z: 18 } })`);
      await step(80);
      const sb = await run<{ last: { blocks: number; edge: string | null } | null }>('__a.stone.state()');
      check((sb.last?.blocks ?? 0) >= 2 && sb.last?.edge === 'frost', `Stonebreaker makes ice shards of ${sb.last?.blocks} blocks`, JSON.stringify(sb.last));
    }

    /* ---- 5. Skill against skill ---------------------------------------------- */
    if (want('clash')) {
      await reset();
      const archer = await foe('archer', 0, 19);
      await step(10, false);
      const inFlight = async (): Promise<boolean> => {
        await run(`__a.hollow.force(${archer}, 'windup')`);
        for (let i = 0; i < 220; i++) {
          await step(1, false);
          if ((await state()).shots.some((s) => s.team === 'hollow')) return true;
        }
        return false;
      };
      let burst = false;
      for (let i = 0; i < 8 && !burst; i++) {
        const before = (await state()).seen.clashes.burst ?? 0;
        // Loose the Starbolt so that its release (0.24 s into the staff's pose, #86) meets the bolt mid-way.
        await run(`__a.hollow.force(${archer}, 'windup')`);
        await step(34 + (i % 6), false);
        await run(`__a.cast('bolt')`);
        for (let f = 0; f < 40 && !burst; f++) {
          await step(1);
          burst = ((await state()).seen.clashes.burst ?? 0) > before;
        }
        if (burst) await shot('bolts-meet');
        await step(40, false);
      }
      check(burst, 'a Starbolt meets an archer’s bolt in the air: both burst', `no burst: ${JSON.stringify((await state()).seen.clashes)}`);
      // Something far stronger just swallows it.
      const hits0 = (await state()).seen.clashes.overpower ?? 0;
      let swallowed = false;
      for (let i = 0; i < 5 && !swallowed; i++) {
        await run(`__a.elements.clear()`);
        // The archer looses about 53 frames after it draws, the orb leaves the hand 28 after the cast: they meet between the two.
        await run(`__a.hollow.force(${archer}, 'windup')`);
        await step(22 + i * 3, false);
        await run(`__a.cast('purple', { target: { x: 0, z: 10 } })`);
        for (let f = 0; f < 60 && !swallowed; f++) {
          await step(1, false);
          swallowed = ((await state()).seen.clashes.overpower ?? 0) > hits0;
        }
        if (!(await run<Array<{ id: number }>>('__a.hollow.list()')).some((h) => h.id === archer)) break;
      }
      if (!swallowed) {
        // The archer may be gone by now: fire the pair by hand through a fresh one.
        const again = await foe('archer', 6, 16);
        for (let i = 0; i < 6 && !swallowed; i++) {
          await run(`__a.hollow.force(${again}, 'windup')`);
          await step(50, false);
          await run(`__a.cast('zoltraak', { target: { x: 6, z: 16 }, charge: 0.9 })`);
          for (let f = 0; f < 30 && !swallowed; f++) {
            await step(1, false);
            swallowed = ((await state()).seen.clashes.overpower ?? 0) > hits0;
          }
        }
      }
      check(swallowed, 'a far stronger skill swallows a bolt and flies on', `no overpower: ${JSON.stringify((await state()).seen.clashes)}`);
      // A slam answered by a blast.
      await reset(false);
      const golem = await foe('golem', 0, 26.5);
      await run(`(async () => { __a.hollow.force(${golem}, 'recover'); for (let i = 0; i < 400 && __a.hollow.fx().hazards === 0; i++) await __a.step(1, { render: false }); })()`);
      const hp = (await game()).player.hp;
      const met = (await state()).met;
      await step(22, false);
      await run(`__a.cast('nova')`);
      await step(25);
      await shot('slam-answered');
      const answered = (await state()).met > met;
      const hazards = (await run<{ hazards: number }>('__a.hollow.fx()')).hazards;
      await step(40, false);
      const hpAfter = (await game()).player.hp;
      check(answered && hazards === 0 && hpAfter >= hp - 1, 'a golem’s slam is cancelled by a blast of equal power in its second half', `slam: answered ${answered}, ${hazards} telegraphs left, hero ${hp.toFixed(0)} → ${hpAfter.toFixed(0)}`);
    }

    /* ---- 6. The hero feels it too ----------------------------------------------- */
    if (want('hero')) {
      await reset(false);
      await foe('warden', 0, 24);
      let burning = false;
      for (let i = 0; i < 60 && !burning; i++) {
        await run('__a.teleport(0, 27.5)');
        await step(8, false);
        burning = Boolean((await state()).hero.burning);
      }
      const hp = (await game()).player.hp;
      const ground = (await run<Array<{ kind: string; team: string }>>('__a.elements.surfaces()')).some((p) => p.kind === 'burning' && p.team === 'hollow');
      check(burning && ground && hp > 0, `the Warden’s slam scorches the ground and sets the hero alight (${hp.toFixed(0)} hp left)`, `hero burning ${burning}, scorched ${ground}`);
    }

    /* ---- 7. Load ------------------------------------------------------------------ */
    if (want('steel')) {
      // What the blade is drawn through goes with it: fire, water, ice, bare ground.
      for (const [paint, status] of [['solar', 'burning'], ['tide', 'soaked'], ['ice', 'chilled'], ['', '']] as const) {
        await reset();
        const id = await spawn('sentinel', 0, 21);
        if (paint === 'ice') await run(`(__a.elements.paint('tide', 0, 26.5, 1.8), __a.elements.paint('frost', 0, 26.5, 1.8))`);
        else if (paint) await run(`__a.elements.paint('${paint}', 0, 26.5, 1.8)`);
        await run(`(async () => { __a.builds.wield('katana'); await __a.step(4); __a.cast('flashcut', { target: { x: 0, z: 18 } }); await __a.step(34); })()`);
        const now = await statusOf(id);
        const got = Object.keys(now).filter((k) => (now[k] ?? 0) > 0);
        if (status) {
          check(got.includes(status), `Flashcut through ${paint} leaves the target ${status}`, `Flashcut through ${paint}: ${JSON.stringify(now)}`);
          await shot(`steel-${paint}`);
        } else check(got.length === 0, 'over bare ground it is plain steel', `plain Flashcut: ${JSON.stringify(now)}`);
      }
      // Walls: each heavy blow costs a block.
      for (const [skill, weapon, z] of [['petal', 'katana', 24.5], ['oath', 'longsword', 27.4], ['shieldrush', 'longsword', 25.5]] as const) {
        await reset();
        await run(`(async () => { __a.builds.wield('${weapon}'); __a.elements.cover(0, ${z}, 0, 1); await __a.step(50, { render: false }); })()`);
        const hp = async (): Promise<number> => (await walls()).reduce((n, w) => n + w.segments.reduce((m, s) => m + Math.max(0, s.hp), 0), 0);
        const before = await hp();
        await run(`(async () => { __a.cast('${skill}', { target: { x: 0, z: ${skill === 'petal' ? z + 1.2 : 20} } }); await __a.step(90, { render: false }); })()`);
        const after = await hp();
        check(after < before - 2, `${skill} strikes a raised wall: ${before.toFixed(0)} → ${after.toFixed(0)} strength`, `${skill} on a wall: ${before} → ${after}`);
      }
      // Reed Storm cuts arrows; Sunder buries fire.
      await reset(false);
      const archer = await foe('archer', 0, 19);
      await run(`(async () => { __a.builds.wield('katana'); await __a.step(10, { render: false }); __a.hollow.force(${archer}, 'windup'); })()`);
      let near = false;
      for (let i = 0; i < 260 && !near; i++) {
        await step(1, false);
        near = (await state()).shots.some((s) => s.team === 'hollow' && s.z > 21);
      }
      const hp0 = (await game()).player.hp;
      await run(`__a.cast('reed', { target: { x: 0, z: 19 }, charge: 1 })`);
      await step(70, false);
      const left = (await state()).shots.filter((s) => s.team === 'hollow').length;
      check(near && left === 0 && (await game()).player.hp >= hp0 - 1, 'Reed Storm cuts an archer’s bolt out of the air', `reed: bolt near ${near}, ${left} left, hero ${hp0} → ${(await game()).player.hp}`);
      await reset();
      await run(`(async () => { __a.builds.wield('longsword'); __a.elements.paint('solar', 0, 23, 2.5); await __a.step(4); })()`);
      const fire = async (): Promise<number> => (await run<{ here: { burning: number } }>('__a.elements.surfaces(0, 23)')).here.burning;
      const lit = await fire();
      await run(`(async () => { __a.cast('sunder', { target: { x: 0, z: 18 } }); await __a.step(70); })()`);
      check(lit > 0.5 && (await fire()) < 0.1, 'Sunder buries the fire along its line', `sunder: fire ${lit} → ${await fire()}`);
      await shot('steel-sunder');
    }

    if (want('load')) {
      const gpu = (): Promise<Gpu> => run<Gpu>('__a.vfx.stats()');
      const crowd = async (): Promise<void> => {
        await run(`(async () => {
          __a.elements.clear();
          const kinds = ['solar', 'tide', 'frost'];
          for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; __a.elements.paint(kinds[i % 3], Math.sin(a) * 17, 12 + Math.cos(a) * 13, 3); }
          for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.6; __a.elements.cover(Math.sin(a) * 8, 14 + Math.cos(a) * 7, Math.sin(a), Math.cos(a)); }
        })()`);
      };
      const CASTS = [
        `(__a.builds.wield('staff'), __a.cast('starfall', { target: { x: 4, z: 16 } }))`,
        `(__a.builds.wield('katana'), __a.castTidal(0))`,
        `(__a.builds.wield('staff'), __a.cast('bastion', { target: { x: 0, z: 18 } }))`,
        `(__a.builds.wield('katana'), __a.castTidal(1))`,
        `(__a.builds.wield('katana'), __a.castTidal(1), __a.cast('breath'), __a.builds.wield('staff'), __a.cast('nova'))`,
        `(__a.builds.wield('staff'), __a.cast('zoltraak', { target: { x: 0, z: 10 }, charge: 0.8 }))`,
        `(__a.builds.wield('staff'), __a.cast('bolt'))`,
        `(__a.builds.wield('staff'), __a.cast('rasengan', { target: { x: 0, z: 18 }, charge: 0.4 }))`,
        `(__a.builds.wield('staff'), __a.cast('thunder', { target: { x: 0, z: 18 } }))`,
        `(__a.builds.wield('katana'), __a.cast('moonfang', { target: { x: 0, z: 0 }, charge: 0.3 }))`,
      ];
      const volley = (n: number): Promise<unknown> =>
        run(`(async () => { const casts = [${CASTS.map((c) => `() => { ${c}; }`).join(', ')}]; for (let i = 0; i < ${n}; i++) { __a.teleport(0, 30); casts[i % casts.length](); await __a.step(10, { render: i % 4 === 3 }); } })()`);
      const settle = (): Promise<unknown> => run(`(async () => { await __a.step(640, { render: false }); __a.training.reset(); __a.elements.clear(); __a.teleport(0, 30); await __a.step(40); })()`);
      await reset();
      await spawn('sentinel', 0, 18);
      await spawn('sentinel', 3, 17);
      // Lazily made pools fill first.
      await volley(60);
      await settle();
      const a = await gpu();
      await volley(100);
      await settle();
      const b = await gpu();
      const line = `geometries ${a.geometries}→${b.geometries}, textures ${a.textures}→${b.textures}, programs ${a.programs}→${b.programs}, materials ${a.materials}→${b.materials}, objects ${a.objects}→${b.objects}`;
      check(b.geometries - a.geometries <= 2 && b.textures === a.textures && b.programs === a.programs && b.materials <= a.materials && b.objects <= a.objects, `100 casts leave nothing behind: ${line}`, `drift after 100 casts: ${line}`);
      await crowd();
      await run(`(() => { __a.settings.set('graphics.fpsCap', 0); __a.camera({ x: 0, y: 22, z: 42 }, { x: 0, y: 0, z: 12 }); })()`);
      await step(40);
      const s = await state();
      await shot('load');
      await run('__a.resume()');
      const fps: number[] = [];
      for (let i = 0; i < 12; i++) {
        await page.waitForTimeout(250);
        fps.push((await game()).fps);
      }
      await run('__a.pause()');
      const live = await state();
      const tail = fps.slice(4);
      const avg = tail.reduce((x, y) => x + y, 0) / tail.length;
      check(s.patches >= 12 && s.covers === 4 && avg >= 60, `${s.patches} patches (${s.cells} m²) and ${s.covers} walls live: ${avg.toFixed(0)} fps, lowest ${Math.min(...tail).toFixed(0)} (after 3 s: ${live.patches} patches, ${live.covers} walls)`, `load: ${s.patches} patches, ${s.covers} walls, ${avg.toFixed(0)} fps`);
      await run('__a.clearCamera()');
    }

    const real = errors.filter((e) => !/favicon|ERR_ABORTED/.test(e));
    if (real.length) fail(`console errors: ${real.slice(0, 3).join(' | ')}`);
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(failed ? 'ELEMENTS FAIL' : 'ELEMENTS PASS');
  process.exit(failed ? 1 : 0);
}

void main();
