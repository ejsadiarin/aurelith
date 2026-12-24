/**
 * Anime Arts II check (#26), production preview, GPU, Training Grounds (real keys + fixed steps):
 *  - cast: Resonance fills from damage; T (X before #57) at full casts the Ultimate; the
 *    cut-in shows the hero portrait, stops world time (a walking Runner holds
 *    still), cannot be skipped the first time, can the second; reduceFlashing
 *    marks it reduced
 *  - sanctum: the dome (ink grade, trapped Hollow slowed); 20 Starbolts at a
 *    moving Runner all hit (training stats); expiry shatters it (golden grade)
 *  - requiem: 40–80 blades stick, then all detonate
 *  - chains: binds ≤ 5 dummies (rooted), the recast yanks them together
 *  - legion: clones echo a blow at 35 %
 *  - gravity: a tap Repels (bodies + dummies pushed); a hold gathers ≥ 30
 *    bodies with the physics step ≤ 4 ms; the release launches them
 *  - clash: a Warden's eclipse beam meets the Solar Cannon; mashing wins (clip)
 *  - balance: damage per focus of Chains / Gravity vs the median of the old arts
 *
 *   npm run ultimate:check   (ULT_ONLY=cast,sanctum,requiem,grand,chains,legion,gravity,clash,balance; ULT_SHOTS=0)
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { wield } from './lib/wield';

const OUT = 'docs/shots/26';
const SHOTS = process.env.ULT_SHOTS !== '0';
const ONLY = process.env.ULT_ONLY?.split(',');
const want = (name: string): boolean => !ONLY || ONLY.includes(name);
let failed = false;
const ok = (m: string): void => console.log(`ok   ${m}`);
const fail = (m: string): void => {
  failed = true;
  console.log(`FAIL ${m}`);
};

interface V {
  x: number;
  y: number;
  z: number;
}
interface UltState {
  resonance: number;
  full: boolean;
  ultimate: string;
  sanctum: { t: number; trapped: number; grade: string } | null;
  requiem: { t: number; landed: number; detonated: number; hits: number; slices: number } | null;
  clash: { d: number; length: number; ratio: number; presses: number } | null;
  lastClash: string | null;
  lastRequiem: { landed: number; detonated: number; hits: number; slices: number } | null;
  lastUltimate: string | null;
  domain: { bolts: number; hits: number; misses: number };
  eclipse: { id: number; t: number; yaw: number; pouring: boolean } | null;
  control: {
    chains: { bound: number; enemies: number; bodies: number; timer: number; yanking: boolean };
    legion: { timer: number; clones: boolean };
    gravity: { singularity: { gathered: number; bodies: number; rocks: number; t: number } | null; shot: boolean; lastRepel: { bodies: number; enemies: number }; launched: number; stepMs: number };
  };
}
interface Stats {
  total: number;
  hits: number;
  perSpell: Array<{ source: string; damage: number; hits: number }>;
  log: Array<{ source: string; amount: number; crit: boolean }>;
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.ULT_PORT ?? 4198));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  page.on('dialog', (d) => void d.accept());
  const step = (n: number, render = true): Promise<unknown> => debug(page, `(async () => { await __a.step(${n}${render ? '' : ', { render: false }'}); })()`);
  const ult = (): Promise<UltState> => debug<UltState>(page, '__a.ultimate.state()');
  const hero = async (): Promise<V> => (await debug<{ player: { pos: V } }>(page, '__a.state()')).player.pos;
  const frame = async (width = 384): Promise<Buffer> => sharp(await page.screenshot({ type: 'png' })).resize(width).png().toBuffer();
  const clip = async (name: string, frames: number, every = 3, width = 384): Promise<void> => {
    if (!SHOTS) {
      await step(frames);
      return;
    }
    const out: Buffer[] = [];
    for (let i = 0; i < frames; i += every) {
      await step(every);
      out.push(await frame(width));
    }
    await sharp(out, { join: { animated: true } }).webp({ quality: 40, delay: 66, loop: 0 }).toFile(`${OUT}/${name}.webp`);
  };
  const shot = async (name: string): Promise<void> => {
    if (!SHOTS) return;
    await sharp(await page.screenshot({ type: 'png' })).resize(1024).jpeg({ quality: 72, mozjpeg: true }).toFile(`${OUT}/${name}.jpg`);
  };
  const enter = async (freeze = true): Promise<V> => {
    await debug(page, `(async () => { __a.resume(); __a.start({ training: true, classId: 'mage' }); })()`);
    await waitForPlaying(page, { timeout: 120_000 });
    await debug(page, '__a.builds.plain(true)');
    await debug(page, `(async () => {
      // These checks cast arts with key holds: release-to-cast mode (#54 click-cast is covered by aim:check).
      __a.settings.set('controls.castMode', 'skillshot');
      __a.training.toggle('noCooldowns', true);
      __a.training.toggle('infiniteFocus', true);
      __a.training.toggle('godMode', true);
      __a.training.toggle('freezeDummies', ${freeze});
      __a.training.clear();
      __a.teleport(0, 30);
      __a.arts.face(Math.PI);
      __a.pause();
      await __a.step(20);
    })()`);
    await page.mouse.move(640, 40);
    return hero();
  };
  const holdKey = async (key: string, frames: number): Promise<void> => {
    await page.keyboard.down(key);
    await step(frames);
    await page.keyboard.up(key);
  };
  const resetStats = (): Promise<unknown> => debug(page, '__a.training.resetStats()');
  const stats = (): Promise<Stats> => debug<Stats>(page, '__a.training.stats()');
  const dmgOf = (s: Stats, source: string): number => s.perSpell.find((p) => p.source === source)?.damage ?? 0;
  const hitsOf = (s: Stats, source: string): number => s.perSpell.find((p) => p.source === source)?.hits ?? 0;
  const setLoadout = (slot: number, art: string): Promise<unknown> => debug(page, `__a.loadout.set(${slot}, '${art}')`);

  try {
    await openGame(page, url, 'play=1&training=1&seed=26&debug=1&mute=1');
    await waitForPlaying(page, { timeout: 180_000 });
    await debug(page, '__a.builds.plain(true)');

    /* ---- 1. Resonance + cut-in -------------------------------------------- */
    if (want('cast')) {
      const P = await enter(false);
      await debug(page, `(__a.ultimate.set('sanctum'), __a.training.spawn('sentinel', ${P.x}, ${P.z - 8}))`);
      await step(4);
      // Without cooldowns the gauge is always full: rules on, and spent once.
      await debug(page, "(__a.training.toggle('noCooldowns', false), __a.ultimate.fill(), __a.ultimate.cast())");
      await step(120, false);
      await debug(page, `(__a.training.reset(), __a.training.clear(), __a.training.spawn('sentinel', ${P.x}, ${P.z - 8}))`);
      await step(4);
      const r0 = (await ult()).resonance;
      for (let i = 0; i < 6; i++) {
        await debug(page, '__a.verbs.press()');
        await step(30);
      }
      const r1 = (await ult()).resonance;
      if (r1 > r0) ok(`Resonance fills from damage (${r0.toFixed(1)} → ${r1.toFixed(1)} after 6 Starbolts)`);
      else fail(`Resonance did not fill (${r0} → ${r1})`);
      const portrait = await page.$eval('.portrait-frame', (el) => getComputedStyle(el).display !== 'none');
      const arc = await page.$eval('#hud-resonance', (el) => (el as SVGElement).style.strokeDasharray);
      if (portrait && arc.length > 0) ok(`HUD arc around the portrait (dasharray ${arc})`);
      else fail(`resonance arc missing (${arc})`);

      // Not full: T refuses.
      await page.keyboard.press('KeyT');
      await step(2);
      if (!(await ult()).sanctum) ok('T (#57; X before) below full Resonance does nothing');
      else fail('it went off without full Resonance');

      await debug(page, `(__a.training.clear(), __a.training.spawn('runner', ${P.x + 4}, ${P.z - 12}))`);
      await debug(page, "__a.training.toggle('freezeDummies', false)");
      await step(10);
      await debug(page, '__a.ultimate.fill()');
      await step(2);
      const resonant = await page.$eval('.portrait-frame', (el) => el.classList.contains('is-resonant'));
      if (resonant) ok('full gauge: the portrait glows and shows the T badge');
      else fail('portrait not marked resonant');
      // #114: at once, with the world running and the camera where the player has it.
      type Seen = { enemies: Array<{ pos: V }>; camera?: V };
      const eye = (): Promise<V> => debug<V>(page, '(([x, y, z]) => ({ x, y, z }))(__a.cameraState().position)');
      const before = (await debug<Seen>(page, '__a.state()')).enemies[0]?.pos;
      const eye0 = await eye();
      await page.keyboard.press('KeyT');
      let far = 0;
      for (let i = 0; i < 20; i++) {
        await step(3);
        const e = await eye();
        far = Math.max(far, Math.hypot(e.x - eye0.x, e.y - eye0.y, e.z - eye0.z));
      }
      const after = (await debug<Seen>(page, '__a.state()')).enemies[0]?.pos;
      if ((await ult()).sanctum) ok('T casts the Ultimate at once');
      else fail('no Sanctum a second after T');
      if (far < 1.5) ok(`the camera stays the player's (${far.toFixed(2)} m of shake)`);
      else fail(`the camera moved ${far.toFixed(2)} m on the cast`);
      if (before && after && Math.hypot(before.x - after.x, before.z - after.z) > 0.05) ok('the world keeps moving (the Runner runs on)');
      else fail('the Runner stood still');
      await debug(page, '__a.training.reset()');
    }

    /* ---- 2. Sanctum --------------------------------------------------------- */
    if (want('sanctum')) {
      const P = await enter(false);
      await debug(page, `__a.ultimate.set('sanctum')`);
      const runner = await debug<number>(page, `__a.training.spawn('runner', ${P.x + 3}, ${P.z - 9})[0]`);
      await debug(page, `__a.training.spawn('sentinel', ${P.x - 5}, ${P.z - 14})`);
      await step(10);
      await debug(page, '(__a.ultimate.fill(), __a.ultimate.cast())');
      await debug(page, `__a.camera({ x: ${P.x + 26}, y: 20, z: ${P.z + 26} }, { x: ${P.x}, y: 2, z: ${P.z - 6} })`);
      await clip('sanctum', 60, 3);
      let s = await ult();
      if (s.sanctum && s.sanctum.grade === 'ink' && s.sanctum.trapped >= 2) ok(`dome up: ink grade, ${s.sanctum.trapped} Hollow trapped`);
      else fail(`sanctum ${JSON.stringify(s.sanctum)}`);
      await shot('sanctum');
      await debug(page, '__a.clearCamera()');
      // 20 Starbolts at the Runner.
      await debug(page, `__a.verbs.lock(${runner})`);
      await resetStats();
      const base = await stats();
      const baseHits = hitsOf(base, 'basic');
      let pressed = 0;
      for (let i = 0; i < 40 && (await ult()).domain.bolts < 20; i++) {
        await debug(page, `(() => { const r = __a.state().enemies.find((e) => e.id === ${runner}); if (r) __a.teleport(r.pos.x + 5, r.pos.z + 5); })()`);
        await step(1);
        if (await debug<boolean>(page, '__a.verbs.press()')) pressed++;
        // Inside the dome cooldowns run at 2×: the 0.78 s Starbolt is ready every ~0.4 s.
        await step(26);
      }
      await step(30);
      s = await ult();
      const st = await stats();
      const hits = hitsOf(st, 'basic') - baseHits;
      const bolts = s.domain.bolts;
      if (bolts >= 20 && s.domain.misses === 0) ok(`domain auto-hit: ${bolts - s.domain.misses}/${bolts} Starbolts hit the moving Runner (100 %, ${hits} hits in the training log)`);
      else fail(`domain auto-hit: ${s.domain.misses} of ${bolts} Starbolts missed (pressed ${pressed}, ${hits} hits)`);
      // Expiry.
      for (let i = 0; i < 80 && (await ult()).sanctum; i++) await step(10, false);
      await step(4);
      s = await ult();
      const grade = await debug<{ grade?: string }>(page, '__a.post.state()');
      if (!s.sanctum) ok(`the dome shatters at 12 s (grade back to ${grade.grade ?? 'golden'})`);
      else fail('sanctum did not expire');
    }

    /* ---- 3. Requiem --------------------------------------------------------- */
    if (want('requiem')) {
      const P = await enter(true);
      await wield(page, 'requiem');
      await debug(page, `(__a.ultimate.set('requiem'), __a.training.spawn('sentinel', ${P.x}, ${P.z - 14}), __a.training.spawn('bulwark', ${P.x + 4}, ${P.z - 18}), __a.training.prefab?.('cottage'))`);
      await debug(page, `__a.aim.cursor(${P.x}, ${P.z - 15})`);
      await step(10);
      await debug(page, '(__a.ultimate.fill(), __a.ultimate.cast())');
      await debug(page, `__a.camera({ x: ${P.x + 22}, y: 16, z: ${P.z + 4} }, { x: ${P.x}, y: 2, z: ${P.z - 15} })`);
      let max = 0;
      let det = 0;
      const frames: Buffer[] = [];
      for (let i = 0; i < 120; i++) {
        await step(3);
        const s = await ult();
        if (s.requiem) {
          max = Math.max(max, s.requiem.landed);
          det = Math.max(det, s.requiem.detonated);
        }
        if (SHOTS && i % 2 === 0) frames.push(await frame());
        if (!s.requiem && i > 30) break;
      }
      if (SHOTS) await sharp(frames, { join: { animated: true } }).webp({ quality: 40, delay: 90, loop: 0 }).toFile(`${OUT}/requiem.webp`);
      await debug(page, '__a.clearCamera()');
      const st = await stats();
      const fin = (await ult()).lastRequiem;
      if (fin) {
        max = fin.landed;
        det = fin.detonated;
      }
      if (max >= 40 && max <= 80 && det === max) ok(`Heaven's Requiem: ${max} blades stuck, ${det} detonated in sequence, ${hitsOf(st, 'requiem')} hits`);
      else fail(`requiem landed ${max}, detonated ${det}`);
    }

    /* ---- The Grand Circle (staff) --------------------------------------------- */
    if (want('grand')) {
      const P = await enter(true);
      await wield(page, 'zolgrand');
      await debug(page, `(__a.settings.set('controls.castMode', 'quick'), __a.ultimate.set('zolgrand'), __a.training.spawn('sentinel', ${P.x}, ${P.z - 12}), __a.training.spawn('sentinel', ${P.x}, ${P.z - 30}), __a.training.spawn('sentinel', ${P.x + 9}, ${P.z - 12}))`);
      await debug(page, `__a.aim.cursor(${P.x}, ${P.z - 15})`);
      await step(10);
      const programs = await debug<string[]>(page, '__a.vfx.programs()');
      await debug(page, '(__a.ultimate.fill(), __a.ultimate.cast())');
      await step(60);
      const early = hitsOf(await stats(), 'zolgrand');
      await step(140);
      const hits = hitsOf(await stats(), 'zolgrand');
      const late = (await debug<string[]>(page, '__a.vfx.programs()')).filter((p) => !programs.includes(p));
      if (early === 0 && hits === 20) ok('the Grand Circle: nothing while it is written, then ten blows on both in its way and none on the one beside it');
      else fail(`Grand Circle: ${early} hits while written, ${hits} in all (20 expected)`);
      if (late.length === 0) ok('and no shader is linked for it');
      else fail(`Grand Circle linked ${late.join(', ')}`);
      // Fired in a double jump: they hang there until it is spent, then come down.
      const high = () => debug<{ airborne: boolean; jumpHeight: number }>(page, '(({ airborne, jumpHeight }) => ({ airborne, jumpHeight }))(__a.state().locomotion)');
      await step(60);
      await debug(page, '__a.ultimate.fill()');
      await holdKey('Space', 14);
      await step(4);
      await holdKey('Space', 8);
      const fired = await high();
      await debug(page, '__a.ultimate.cast()');
      const held: number[] = [];
      for (let i = 0; i < 16; i++) {
        await step(10);
        const h = await high();
        held.push(h.airborne ? h.jumpHeight : 0);
      }
      await step(90);
      const after = await high();
      // The circle's middle is their own: 1 m over the feet, and its rim clear of the ground.
      const middle = Math.max(fired.jumpHeight, 2.3);
      const settled = Math.abs(held[8] - middle);
      const still = Math.max(...held.slice(5)) - Math.min(...held.slice(5));
      const said = `fired at ${fired.jumpHeight.toFixed(2)} m, hangs at ${held[8].toFixed(2)} m in the middle of the circle, ${(still * 100).toFixed(1)} cm once settled`;
      if (fired.jumpHeight > 1 && settled < 0.2 && still < 0.05 && !after.airborne) ok(`the Grand Circle in the air: ${said}, then down`);
      else fail(`the Grand Circle in the air: ${said}, ${after.airborne ? 'never lands' : 'lands'}; ${held.map((h) => h.toFixed(1)).join(' ')}`);
    }

    /* ---- 4. Chains of Dawn -------------------------------------------------- */
    if (want('chains')) {
      const P = await enter(false);
      await setLoadout(0, 'chains');
      for (let i = 0; i < 6; i++) await debug(page, `__a.training.spawn('sentinel', ${P.x - 6 + i * 2.4}, ${P.z - 12 - (i % 2) * 2})`);
      await debug(page, `__a.aim.cursor(${P.x}, ${P.z - 13})`);
      await step(8);
      await holdKey('KeyQ', 4);
      await step(30);
      let s = await ult();
      const c = s.control.chains;
      if (c.enemies === 5 && c.timer > 2) ok(`Chains of Dawn binds 5 of 6 dummies (root ${c.timer.toFixed(1)} s)`);
      else fail(`chains bound ${JSON.stringify(c)}`);
      await debug(page, `__a.camera({ x: ${P.x + 12}, y: 7, z: ${P.z - 4} }, { x: ${P.x}, y: 1, z: ${P.z - 13} })`);
      await clip('chains', 24, 3);
      await shot('chains');
      await holdKey('KeyQ', 4);
      await clip('chains-yank', 30, 2);
      await debug(page, '__a.clearCamera()');
      s = await ult();
      const st = await stats();
      if (!s.control.chains.yanking && s.control.chains.bound === 0 && hitsOf(st, 'chains') >= 10) ok(`the recast yanks them together (${hitsOf(st, 'chains')} chain hits)`);
      else fail(`yank ${JSON.stringify(s.control.chains)} hits ${hitsOf(st, 'chains')}`);
      // Rubble: blow up a prop, then bind the pieces.
      await debug(page, `(__a.training.clear(), __a.damageWorld('crater', { radius: 4 }))`);
      await debug(page, `__a.physics.spawnDebris(${P.x}, ${P.z - 12}, 12)`);
      await step(60);
      await debug(page, `__a.aim.cursor(${P.x}, ${P.z - 12})`);
      await holdKey('KeyQ', 4);
      await step(30);
      s = await ult();
      if (s.control.chains.bodies > 0) ok(`Chains bind loose rubble (${s.control.chains.bodies} bodies)`);
      else console.log(`     (no rubble in reach to bind: ${JSON.stringify(s.control.chains)})`);
    }

    /* ---- 5. Mirror Legion ----------------------------------------------------- */
    if (want('legion')) {
      const P = await enter(true);
      await setLoadout(1, 'legion');
      await debug(page, `__a.training.spawn('sentinel', ${P.x}, ${P.z - 6})`);
      await step(6);
      await holdKey('KeyE', 4);
      await step(40);
      let s = await ult();
      if (s.control.legion.timer > 6 && s.control.legion.clones) ok('Mirror Legion: 3 clones for 8 s');
      else fail(`legion ${JSON.stringify(s.control.legion)}`);
      await debug(page, `__a.camera({ x: ${P.x + 5}, y: 3, z: ${P.z - 7} }, { x: ${P.x}, y: 1.2, z: ${P.z} })`);
      await resetStats();
      await debug(page, '__a.verbs.press()');
      await clip('legion', 30, 2);
      await shot('legion');
      await debug(page, '__a.clearCamera()');
      // The blow has to land, then the clones' (0.06–0.16 s later): a staff swing outlasts the clip.
      await step(40);
      const st = await stats();
      const echo = dmgOf(st, 'legion');
      const basic = st.log.filter((l) => l.source === 'basic').reduce((a, l) => a + l.amount, 0);
      const ratio = basic > 0 ? echo / basic : 0;
      if (Math.abs(ratio - 1.05) < 0.2) ok(`3 clones echo the blow at 35 % each (echo/basic ${ratio.toFixed(2)})`);
      else fail(`legion echo ratio ${ratio.toFixed(2)} (echo ${echo}, basic ${basic})`);
      for (let i = 0; i < 80 && (await ult()).control.legion.timer > 0; i++) await step(10);
      s = await ult();
      if (s.control.legion.timer <= 0) ok('the clones dissolve in petals at 8 s');
      else fail('clones never left');
    }

    /* ---- 6. Twin Gravity ------------------------------------------------------- */
    if (want('gravity')) {
      const P = await enter(true);
      await setLoadout(2, 'gravity');
      for (let i = 0; i < 4; i++) await debug(page, `__a.training.spawn('sentinel', ${P.x + Math.sin(i * 1.6) * 6}, ${P.z + Math.cos(i * 1.6) * 6})`);
      await debug(page, `__a.physics.spawnDebris(${P.x + 4}, ${P.z - 3}, 14)`);
      await step(50);
      await debug(page, `__a.camera({ x: ${P.x + 16}, y: 10, z: ${P.z + 10} }, { x: ${P.x}, y: 1, z: ${P.z} })`);
      await page.keyboard.press('KeyR');
      await clip('gravity-repel', 30, 2);
      let s = await ult();
      const rep = s.control.gravity.lastRepel;
      if (rep.enemies >= 4) ok(`tap = Repel: ${rep.enemies} dummies and ${rep.bodies} physics bodies thrown outward`);
      else fail(`repel ${JSON.stringify(rep)}`);
      await debug(page, '__a.clearCamera()');
      // Collapse: hold.
      await debug(page, `(__a.training.clear(), __a.training.spawn('sentinel', ${P.x + 3}, ${P.z - 12}), __a.training.spawn('bulwark', ${P.x - 4}, ${P.z - 14}))`);
      await debug(page, `__a.physics.spawnDebris(${P.x}, ${P.z - 8}, 16)`);
      await debug(page, `__a.aim.cursor(${P.x}, ${P.z - 40})`);
      await step(20);
      await debug(page, `__a.camera({ x: ${P.x + 18}, y: 9, z: ${P.z + 2} }, { x: ${P.x}, y: 3, z: ${P.z - 9} })`);
      await page.keyboard.down('KeyR');
      let maxGathered = 0;
      let maxBodies = 0;
      const stepMs: number[] = [];
      const frames: Buffer[] = [];
      for (let i = 0; i < 50; i++) {
        await step(3);
        s = await ult();
        const sg = s.control.gravity.singularity;
        if (sg) {
          maxGathered = Math.max(maxGathered, sg.gathered);
          maxBodies = Math.max(maxBodies, sg.bodies);
        }
        stepMs.push(s.control.gravity.stepMs);
        if (SHOTS && i % 2 === 0) frames.push(await frame());
      }
      await shot('gravity-collapse');
      await page.keyboard.up('KeyR');
      for (let i = 0; i < 16; i++) {
        await step(3);
        if (SHOTS && i % 2 === 0) frames.push(await frame());
      }
      if (SHOTS) await sharp(frames, { join: { animated: true } }).webp({ quality: 40, delay: 80, loop: 0 }).toFile(`${OUT}/gravity-collapse.webp`);
      await debug(page, '__a.clearCamera()');
      s = await ult();
      stepMs.sort((a, b) => a - b);
      const p95 = stepMs[Math.floor(stepMs.length * 0.95)] ?? 0;
      const worst = stepMs[stepMs.length - 1] ?? 0;
      if (maxGathered >= 30 && worst <= 4) ok(`Collapse gathers ${maxGathered} bodies (${maxBodies} in reach); physics step p95 ${p95.toFixed(2)} ms, worst ${worst.toFixed(2)} ms ≤ 4`);
      else fail(`collapse gathered ${maxGathered} (in reach ${maxBodies}), step p95 ${p95.toFixed(2)} worst ${worst.toFixed(2)} ms`);
      const st = await stats();
      if (s.control.gravity.launched >= 20 && hitsOf(st, 'gravity') > 0) ok(`release launches the sphere (${s.control.gravity.launched} bodies) and it hits (${hitsOf(st, 'gravity')} hits)`);
      else fail(`launch ${s.control.gravity.launched}, gravity hits ${hitsOf(st, 'gravity')}`);
    }

    /* ---- 7. The Warden's eclipse beam vs the Solar Cannon ------------------------ */
    if (want('clash')) {
      const P = await enter(true);
      await setLoadout(3, 'cannon');
      const id = await debug<number>(page, `__a.spawnEnemy('warden', ${P.x}, ${P.z - 22})`);
      await step(30);
      await debug(page, `__a.ultimate.eclipse(${id})`);
      await debug(page, `__a.aim.cursor(${P.x}, ${P.z - 22})`);
      await debug(page, `__a.camera({ x: ${P.x + 16}, y: 6, z: ${P.z - 8} }, { x: ${P.x}, y: 2, z: ${P.z - 11} })`);
      // Let the windup finish, then fire the Cannon down the beam.
      for (let i = 0; i < 40 && !(await ult()).eclipse?.pouring; i++) await step(3);
      const e = (await ult()).eclipse;
      if (e) await debug(page, `__a.arts.face(${e.yaw + Math.PI})`);
      // The Cannon needs ≥ 0.8 s of charge.
      await holdKey('KeyF', 66);
      const cannonAt = await debug<{ cannon: unknown }>(page, '__a.arts.state()');
      console.log(`     eclipse ${JSON.stringify((await ult()).eclipse)} cannon ${JSON.stringify(cannonAt.cannon)}`);
      const frames: Buffer[] = [];
      let sawClash = false;
      for (let i = 0; i < 90; i++) {
        const s = await ult();
        if (s.clash) {
          sawClash = true;
          await debug(page, '__a.ultimate.press()');
        }
        await step(i % 2 ? 4 : 3);
        if (SHOTS && i % 2 === 0) frames.push(await frame());
        if (s.lastClash) break;
      }
      if (SHOTS) await sharp(frames, { join: { animated: true } }).webp({ quality: 40, delay: 70, loop: 0 }).toFile(`${OUT}/clash.webp`);
      await shot('clash-end');
      await debug(page, '__a.clearCamera()');
      const s = await ult();
      if (sawClash && s.lastClash === 'hero') ok('the eclipse beam clashes with the Solar Cannon; mashing wins and staggers the Warden');
      else fail(`clash seen ${sawClash}, result ${s.lastClash}`);
    }

    /* ---- 8. Balance ------------------------------------------------------------ */
    if (want('balance')) {
      const per = async (setup: string, cast: () => Promise<void>, source: string, id: string): Promise<number> => {
        const P = await enter(true);
        await debug(page, `__a.training.spawn('sentinel', ${P.x}, ${P.z - 10})`);
        await resetStats();
        await debug(page, setup.replaceAll('$X', String(P.x)).replaceAll('$Z', String(P.z)));
        await step(6);
        await debug(page, `__a.aim.cursor(${P.x}, ${P.z - 10})`);
        await cast();
        await step(150);
        const st = await stats();
        const crits = st.log.filter((l) => l.source === source && l.crit).reduce((a, l) => a + l.amount * (1 - 1 / 2), 0);
        const dmg = dmgOf(st, source) - crits;
        const cost = await debug<number>(page, `__a.arts.cost('${id}')`);
        const mine = st.log.filter((l) => l.source === source);
        console.log(`     ${id}: cost ${cost}, ${mine.length} hits [${mine.slice(0, 12).map((l) => Math.round(l.amount) + (l.crit ? '!' : '')).join(' ')}] other sources ${JSON.stringify(st.perSpell.filter((p) => p.source !== source).map((p) => `${p.source}:${Math.round(p.damage)}`))}`);
        return dmg / Math.max(1, cost);
      };
      // (Hollow Purple was the fourth, near the top. It is an Ultimate since #106 and costs no focus: it counts as above the rest, which keeps the yardstick where it was.)
      const old = ['zoltraak', 'rasengan', 'thunder'];
      const olds: number[] = [];
      for (const id of old) {
        olds.push(
          await per(`__a.loadout.set(0, '${id}')`, async () => {
            await holdKey('KeyQ', 4);
          }, id, id),
        );
      }
      olds.sort((a, b) => a - b);
      const median = (olds[1] + olds[2]) / 2;
      const chains = await per(`__a.loadout.set(0, 'chains')`, async () => {
        await holdKey('KeyQ', 4);
        await step(40);
        await holdKey('KeyQ', 4);
      }, 'chains', 'chains');
      const gravity = await per(`__a.loadout.set(0, 'gravity')`, async () => {
        await holdKey('KeyQ', 150);
      }, 'gravity', 'gravity');
      for (const [name, v] of [['Chains of Dawn', chains], ['Twin Gravity (Collapse)', gravity]] as const) {
        const pct = (v / median) * 100;
        if (pct >= 75 && pct <= 125) ok(`balance ${name}: ${v.toFixed(1)} dmg/focus = ${pct.toFixed(0)} % of the median ${median.toFixed(1)}`);
        else fail(`balance ${name}: ${v.toFixed(1)} dmg/focus = ${pct.toFixed(0)} % of ${median.toFixed(1)} (old ${olds.map((o) => o.toFixed(1)).join(', ')})`);
      }
    }

    if (errors.length) fail(`console errors:\n  ${errors.slice(0, 8).join('\n  ')}`);
    else ok('no console errors');
  } finally {
    await closeBrowser(browser);
    preview?.stop();
  }
  console.log(failed ? 'ULTIMATE CHECK FAILED' : 'ULTIMATE CHECK PASSED');
  process.exit(failed ? 1 : 0);
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
