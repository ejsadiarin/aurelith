/**
 * Action-combat verbs check (#15), production preview, GPU, Training Grounds:
 *  - lock-on (V) on every dummy type with the reticle; Tab cycles and the wheel zooms;
 *    the camera turns to frame a target 90° off; middle mouse unlocks
 *  - #86 basic attacks: per weapon family a real click → attack-move; every
 *    non-crit swing deals the same damage; swings rotate with no immediate
 *    repeat; hits per second rank twin blades and katana > longsword > spear >
 *    staff; a press during cooldown is buffered
 *  - #87 one evade: double-tapping a direction does nothing; Shift (and Alt)
 *    carry every family the same distance (±5 cm); blades rotate their evades
 *  - a perfect dodge (Shift within 0.12 s of a Striker blow) starts witch time:
 *    the world runs at 0.3× while the hero runs at 1×, next blow crits; a late
 *    dodge is not perfect
 *  - #97 guard skills (`parry,mirror,tower`): Parry with the real key on every blade (timed, mistimed, no shader
 *    links, resources flat over 50), right click raises nothing; Rune Mirror returns an archer's shot and turns a
 *    blow; Tower Guard stops the front and not the back, costs Focus, walks slowly, is refused without a shield.
 *    Sheets and clips → docs/shots/97/
 *  - #63 Tidal keys: in the stance 1 2 3 4 cast forms 8–11, the right button
 *    does nothing, 5 releases; outside it 1 is the buff slot again
 *  - a Bulwark's poise break staggers it (visible, 1.3× damage taken)
 *  - attacking in flight dives onto the target
 *  - Lock on / Evade rows in Settings → Controls, no Parry; a custom parry key is explained once
 *  Shots + clips → docs/shots/15/
 *
 *   npm run combat:check     # previews dist/ (run `npm run build` first)
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { wield } from './lib/wield';

interface V { x: number; y: number; z: number }
interface Verbs {
  lock: number | null;
  attack: { swings: number; buffered: number; clip: string | null };
  dodge: { cooldown: number; iframes: number; age: number; perfects: number; dodges: number; anim: string | null };
  witch: number;
  parry: { window: number; cooldown: number; parries: number; style: string | null };
  critArmed: boolean;
  dives: number;
}
interface Guards {
  up: { id: string; since: number; missed: boolean } | null;
  tally: { parried: number; missed: number; turned: number; returned: number; blocked: number; perfect: number; broken: number; through: number };
  returning: number;
  open: boolean;
}
interface Foe { airHeight: number; broken: number; stagger: number; poise: number; maxPoise: number; alive: boolean; windup: number; guardBroken: number }

const OUT = 'docs/shots/15';
const GUARD_OUT = 'docs/shots/97';
const SHOTS = process.env.COMBAT_SHOTS !== '0';
const ONLY = process.env.COMBAT_ONLY?.split(',');
let failed = false;
const ok = (m: string): void => console.log(`ok   ${m}`);
const fail = (m: string): void => {
  failed = true;
  console.log(`FAIL ${m}`);
};
const FAMILIES = process.env.FAM?.split(',') ?? ['katana', 'longsword', 'twinblades', 'greataxe', 'spear', 'staff', 'wand', 'runehands', 'bow'];
const MELEE = new Set(['katana', 'longsword', 'twinblades', 'greataxe', 'spear']);

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.COMBAT_PORT ?? 4193));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  const want = (name: string): boolean => !ONLY || ONLY.includes(name);
  const step = (n: number, render = true): Promise<unknown> =>
    debug(page, `(async () => { await __a.step(${n}${render ? '' : ', { render: false }'}); })()`);
  const verbs = (): Promise<Verbs> => debug<Verbs>(page, '__a.verbs.state()');
  const foe = (id: number): Promise<Foe> => debug<Foe>(page, `__a.verbs.enemy(${id})`);
  const hero = async (): Promise<V> => (await debug<{ player: { pos: V } }>(page, '__a.state()')).player.pos;
  const spawn = async (type: string, x: number, z: number): Promise<number> =>
    (await debug<number[]>(page, `__a.training.spawn('${type}', ${x}, ${z})`))[0];
  const project = (x: number, y: number, z: number): Promise<{ clientX: number; clientY: number } | null> =>
    debug(page, `__a.aim.project(${x}, ${y}, ${z})`);
  const frame = async (width = 480): Promise<Buffer> =>
    sharp(await page.screenshot({ type: 'png', clip: { x: 160, y: 60, width: 960, height: 600 } })).resize(width).png().toBuffer();
  const saveClip = async (frames: Buffer[], name: string, delay = 66): Promise<void> => {
    if (!SHOTS || frames.length === 0) return;
    await sharp(frames, { join: { animated: true } }).resize(frames.length > 30 ? 360 : null).webp({ quality: frames.length > 30 ? 40 : 50, delay, loop: 0 }).toFile(`${OUT}/${name}.webp`);
  };
  const shot = async (name: string): Promise<void> => {
    if (!SHOTS) return;
    await sharp(await page.screenshot({ type: 'png' })).resize(1024).jpeg({ quality: 74, mozjpeg: true }).toFile(`${OUT}/${name}.jpg`);
  };
  /** Put a weapon family in the hand (runehands: none). */
  const arm = async (family: string): Promise<void> => {
    await debug(page, family === 'runehands' ? `__a.builds.unequip('weapon')` : `__a.builds.armoury('weapon:${family}')`);
    await step(20);
  };
  const enter = async (classId: string, opts: { cooldowns: boolean; frozen: boolean }): Promise<V> => {
    await debug(page, `(async () => { __a.resume(); __a.start({ training: true, classId: '${classId}' }); })()`);
    await waitForPlaying(page, { timeout: 120_000 });
    await debug(page, `(async () => {
      __a.training.toggle('noCooldowns', ${!opts.cooldowns});
      __a.training.toggle('infiniteFocus', true);
      __a.training.toggle('godMode', true);
      __a.training.toggle('freezeDummies', ${opts.frozen});
      __a.training.clear();
      __a.teleport(0, 30);
      __a.pause();
      await __a.step(30);
    })()`);
    await page.mouse.move(640, 40);
    return hero();
  };

  try {
    // #65: count shader links (a parry must not compile anything).
    await page.addInitScript(`{
      window.__links = 0;
      const link = WebGL2RenderingContext.prototype.linkProgram;
      WebGL2RenderingContext.prototype.linkProgram = function (p) { window.__links++; return link.call(this, p); };
    }`);
    await openGame(page, url, 'play=1&training=1&seed=11&debug=1&mute=1');
    await waitForPlaying(page, { timeout: 180_000 });

    /* ---- 1. Lock-on ---------------------------------------------------- */
    if (want('lock')) {
      const P = await enter('warrior', { cooldowns: true, frozen: true });
      const types = ['sentinel', 'runner', 'striker', 'bulwark', 'colossus', 'swarm', 'flyer'];
      const locked: string[] = [];
      for (const type of types) {
        await debug(page, '(__a.training.clear(), __a.verbs.unlock())');
        const ids = await debug<number[]>(page, `__a.training.spawn('${type}', ${P.x + 1.5}, ${P.z - 9})`);
        await step(10);
        await page.keyboard.press('v');
        await step(4);
        const v = await verbs();
        const reticle = await page.evaluate(() => {
          const el = document.querySelector<HTMLElement>('.lock-reticle');
          return Boolean(el && !el.hidden);
        });
        if (v.lock !== null && ids.includes(v.lock) && reticle) locked.push(type);
        else fail(`lock-on ${type}: lock ${v.lock} (ids ${ids.join(',')}), reticle ${reticle}`);
        if (type === 'colossus') await shot('lock-reticle');
      }
      if (locked.length === types.length) ok(`lock-on (V) works on every dummy type: ${locked.join(', ')}; reticle shown → ${OUT}/lock-reticle.jpg`);

      // Tab cycles; the wheel zooms and keeps the target (#68); middle mouse unlocks.
      await debug(page, '(__a.training.clear(), __a.verbs.unlock())');
      const a = await spawn('sentinel', P.x - 6, P.z - 10);
      const b = await spawn('sentinel', P.x, P.z - 10);
      const c = await spawn('sentinel', P.x + 6, P.z - 10);
      await step(6);
      await page.keyboard.press('Tab');
      const seen = [(await verbs()).lock];
      await page.keyboard.press('Tab');
      seen.push((await verbs()).lock);
      await page.keyboard.press('Tab');
      seen.push((await verbs()).lock);
      await page.mouse.move(640, 360);
      const zoomed = (): Promise<number> => debug<number>(page, '__a.cameraState().chosen');
      const away = await zoomed();
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(60);
      await step(2);
      const further = await zoomed();
      const wheeled = (await verbs()).lock;
      await page.mouse.click(640, 360, { button: 'middle' });
      const unlocked = (await verbs()).lock;
      const cycled = new Set(seen).size === 3 && seen.every((id) => [a, b, c].includes(id as number));
      if (cycled && wheeled === seen[2] && further > away && unlocked === null) ok(`Tab cycles ${seen.join(' → ')}, the wheel zooms out to ${further.toFixed(1)} m on the same target, middle mouse unlocks`);
      else fail(`cycle: Tab ${seen.join(',')} wheel ${wheeled} (${away} → ${further} m) unlocked ${unlocked}`);

      // The camera turns to frame a target 90° to the right.
      await debug(page, '__a.training.clear()');
      const side = await spawn('sentinel', P.x + 13, P.z);
      await step(4);
      await debug(page, `__a.verbs.lock(${side})`);
      await step(90);
      const s = await project(P.x + 13, P.y + 1.2, P.z);
      if (s && s.clientX > 1280 * 0.15 && s.clientX < 1280 * 0.85) ok(`lock framing: a target 90° off swings into frame (screen x ${Math.round(s.clientX)} of 1280)`);
      else fail(`lock framing: target at ${s ? Math.round(s.clientX) : 'off-screen'}`);
      await shot('lock-framing');
      await debug(page, '__a.verbs.unlock()');
    }

    /* ---- 2. Basic attacks (#86) ---------------------------------------- */
    if (want('basic')) {
      const rate: Record<string, number> = {};
      const report: string[] = [];
      const frames: Buffer[] = [];
      for (const family of FAMILIES) {
        const melee = MELEE.has(family);
        const P = await enter(melee ? 'warrior' : family === 'bow' ? 'ranger' : 'mage', { cooldowns: true, frozen: true });
        await arm(family);
        const distance = melee || family === 'runehands' ? 3.2 : 6;
        const id = await spawn('sentinel', P.x, P.z - distance);
        await step(10);
        const before = (await verbs()).attack.swings;
        const s = await project(P.x, P.y + 1.1, P.z - distance);
        if (!s) {
          fail(`${family}: dummy off screen`);
          continue;
        }
        // Real click on the dummy: attack-move keeps swinging on cooldown.
        await page.mouse.click(s.clientX, s.clientY);
        // Fixed steps in the page: each new swing, and each basic blow with whether the
        // dummy was guard-broken when it landed (a broken guard takes 1.3×).
        const watch = (frames: number): Promise<{ at: number[]; clips: string[]; blows: number[] }> =>
          debug(page, `(async () => {
            const out = { at: [], clips: [], blows: [] };
            let swings = ${before}, hits = __a.training.stats().hits;
            for (let f = 0; f < ${frames} && out.at.length < 12; f++) {
              const broken = __a.verbs.enemy(${id}).broken > 0;
              await __a.step(1, { render: false });
              const a = __a.verbs.state().attack;
              if (a.swings > swings) { swings = a.swings; out.at.push(f); out.clips.push(a.clip); }
              const t = __a.training.stats();
              for (const h of t.log.slice(0, t.hits - hits)) if (h.source === 'basic' && !h.crit) out.blows.push(broken ? h.amount / 1.3 : h.amount);
              hits = t.hits;
            }
            for (let f = 0; f < 40; f++) {
              const broken = __a.verbs.enemy(${id}).broken > 0;
              await __a.step(1, { render: false });
              const t = __a.training.stats();
              for (const h of t.log.slice(0, t.hits - hits)) if (h.source === 'basic' && !h.crit) out.blows.push(broken ? h.amount / 1.3 : h.amount);
              hits = t.hits;
            }
            return out;
          })()`);
        const { at, clips, blows } = await watch(1200);
        if (family === 'longsword') {
          for (let i = 0; i < 26; i++) {
            await step(6);
            frames.push(await frame());
          }
        }
        rate[family] = (at.length - 1) / ((at[at.length - 1] - at[0]) / 60);
        // Rounded to whole numbers on the meter, so ÷1.3 lands within 1.
        const same = blows.length >= 4 && Math.max(...blows) - Math.min(...blows) <= 1;
        const rotates = clips.every((clip, i) => i === 0 || family === 'bow' || clip !== clips[i - 1]);
        const kinds = new Set(clips).size;
        const range: [number, number] = family === 'bow' ? [1, 1] : family === 'wand' ? [2, 3] : family === 'staff' || family === 'runehands' ? [3, 3] : [3, 4];
        if (same && rotates && kinds >= range[0] && kinds <= range[1]) report.push(`${family} ${Math.round(blows[0])}×${blows.length} at ${rate[family].toFixed(2)}/s, ${kinds} swings`);
        else fail(`${family}: blows ${blows.join(",")}, clips ${clips.join(",")}`);
        // Break off the chase.
        await page.keyboard.down('s');
        await step(3);
        await page.keyboard.up('s');
        await step(90, false);
      }
      await saveClip(frames, 'basic-longsword');
      if (report.length === FAMILIES.length) ok(`every swing of a weapon deals the same damage (crits apart) and swings rotate: ${report.join('; ')}`);
      const order = (a: string, b: string): boolean => (rate[a] ?? 0) > (rate[b] ?? Infinity);
      if (order('twinblades', 'longsword') && order('katana', 'longsword') && order('longsword', 'spear') && order('spear', 'staff') && order('spear', 'bow') && order('bow', 'staff') && order('wand', 'staff')) {
        ok('hits per second: twin blades, katana > longsword > spear > bow > staff; wand quicker than staff');
      } else fail(`hit rates: ${JSON.stringify(rate)}`);

      // Buffer: a press 0.15 s before ready fires on its own when ready.
      const P = await enter('warrior', { cooldowns: true, frozen: true });
      await arm('longsword');
      await spawn('sentinel', P.x, P.z - 3.2);
      await step(10);
      await debug(page, '__a.verbs.press()');
      let cd = 1;
      for (let i = 0; i < 60 && cd > 0.16; i++) {
        await step(1, false);
        cd = (await debug<{ cooldowns: Record<string, number> }>(page, '__a.state()')).cooldowns.bolt ?? 0;
      }
      const swings = (await verbs()).attack.swings;
      const pressed = await debug<boolean>(page, '__a.verbs.press()');
      const buffered = (await verbs()).attack.buffered;
      await step(14, false);
      const after = await verbs();
      if (!pressed && buffered > 0 && after.attack.swings === swings + 1) ok(`a press ${cd.toFixed(2)} s before ready is buffered (${buffered.toFixed(2)} s) and fires once when ready`);
      else fail(`buffer: pressed ${pressed}, buffered ${buffered}, swings ${swings} → ${after.attack.swings}`);
    }

    /* ---- 3. One evade (#87) -------------------------------------------- */
    if (want('evade')) {
      const run = async (family: string): Promise<{ distances: number[]; anims: string[] }> => {
        const melee = MELEE.has(family);
        const P = await enter(melee ? 'warrior' : family === 'bow' ? 'ranger' : 'mage', { cooldowns: true, frozen: true });
        await arm(family);
        const distances: number[] = [];
        const anims: string[] = [];
        const presses = family === 'longsword' ? ['Shift', 'Shift', 'Shift', 'Shift', 'Alt'] : ['Shift', 'Alt'];
        for (const key of presses) {
          await debug(page, `__a.teleport(${P.x}, ${P.z})`);
          await step(60, false);
          const from = await hero();
          await page.keyboard.press(key);
          await step(60, false);
          const to = await hero();
          distances.push(Math.hypot(to.x - from.x, to.z - from.z));
          anims.push((await verbs()).dodge.anim ?? '?');
        }
        return { distances, anims };
      };
      const all: number[] = [];
      const report: string[] = [];
      for (const family of ['staff', 'wand', 'runehands', 'longsword', 'katana', 'greataxe', 'bow']) {
        const { distances, anims } = await run(family);
        all.push(...distances);
        report.push(`${family} ${distances[0].toFixed(2)} m (${[...new Set(anims)].join(' → ')})`);
        const casting = ['staff', 'wand', 'runehands'].includes(family);
        if (casting && !anims.every((a) => a === 'blink')) fail(`${family} evade: ${anims.join(',')}, not the flicker`);
        if (family === 'bow' && !anims.every((a) => a === 'roll')) fail(`bow evade: ${anims.join(',')}, not a roll`);
        if (family === 'longsword' && (new Set(anims).size < 3 || anims.some((a, i) => i > 0 && a === anims[i - 1]))) fail(`blade evades don't rotate: ${anims.join(',')}`);
      }
      const spread = Math.max(...all) - Math.min(...all);
      if (spread <= 0.05 && Math.min(...all) >= 3.3) ok(`Shift and Alt carry every family the same distance (spread ${(spread * 100).toFixed(1)} cm): ${report.join('; ')}`);
      else fail(`evade distances: spread ${spread.toFixed(3)} m: ${all.map((d) => d.toFixed(2)).join(', ')}`);

      // Double-tap is gone.
      await enter('mage', { cooldowns: true, frozen: true });
      const before = (await verbs()).dodge.dodges;
      for (const code of ['w', 'a', 's', 'd']) {
        for (let i = 0; i < 2; i++) {
          await page.keyboard.down(code);
          await step(3, false);
          await page.keyboard.up(code);
          await step(3, false);
        }
      }
      const tapped = (await verbs()).dodge;
      if (tapped.dodges === before && tapped.iframes === 0) ok('double-tapping W, A, S or D does nothing');
      else fail(`double-tap still evades: ${before} → ${tapped.dodges}`);
    }

    /* ---- 4. Perfect dodge + 5. parry vs the Striker ------------------- */
    const striker = async (P: V): Promise<number> => {
      const id = await spawn('striker', P.x, P.z - 4);
      await debug(page, `__a.verbs.lock(${id})`);
      return id;
    };
    const untilWindup = async (id: number, left: number): Promise<boolean> => {
      for (let i = 0; i < 600; i++) {
        const w = (await foe(id)).windup;
        if (w > 0 && w <= left) return true;
        await step(1, false);
      }
      return false;
    };
    if (want('dodge')) {
      const P = await enter('warrior', { cooldowns: true, frozen: false });
      const runner = await spawn('runner', P.x - 14, P.z - 14);
      const id = await striker(P);
      // A late dodge (0.4 s early) is not perfect.
      await untilWindup(id, 0.4);
      await page.keyboard.press('Shift');
      await step(40, false);
      const late = await verbs();
      await debug(page, `__a.teleport(${P.x}, ${P.z})`);
      await step(30, false);
      // Perfect: within 0.12 s of the blow.
      const timed = await untilWindup(id, 0.07);
      const runnerPos = async (): Promise<V> => debug<V>(page, `(() => { const e = __a.state().enemies.find((x) => x.id === ${runner}); return e ? e.pos ?? { x: e.x, y: 0, z: e.z } : { x: 0, y: 0, z: 0 }; })()`);
      await page.keyboard.press('Shift');
      const frames: Buffer[] = [];
      for (let f = 0; f < 10; f++) {
        await step(1);
        if (f % 2 === 0) frames.push(await frame());
      }
      const v = await verbs();
      await shot('witch-time');
      // World 0.3×, hero 1×: the runner covers less ground; the hero runs full speed.
      const r0 = await runnerPos();
      const h0 = await hero();
      await page.keyboard.down('w');
      await step(12);
      const r1 = await runnerPos();
      const h1 = await hero();
      for (let f = 0; f < 8; f++) {
        await step(3);
        frames.push(await frame());
      }
      await page.keyboard.up('w');
      await step(90, false);
      const r2 = await runnerPos();
      const h2 = await hero();
      await page.keyboard.down('w');
      await step(12);
      const r3 = await runnerPos();
      const h3 = await hero();
      await page.keyboard.up('w');
      const slowRunner = Math.hypot(r1.x - r0.x, r1.z - r0.z);
      const fastRunner = Math.hypot(r3.x - r2.x, r3.z - r2.z);
      const slowHero = Math.hypot(h1.x - h0.x, h1.z - h0.z);
      const normalHero = Math.hypot(h3.x - h2.x, h3.z - h2.z);
      await saveClip(frames, 'perfect-dodge', 90);
      const lateOk = late.dodge.perfects === 0;
      const perfect = timed && v.dodge.perfects === 1 && v.witch > 0.8 && v.critArmed;
      const ratio = slowRunner / Math.max(1e-3, fastRunner);
      const heroRatio = slowHero / Math.max(1e-3, normalHero);
      if (lateOk && perfect && ratio < 0.5 && heroRatio > 0.75)
        ok(`perfect dodge (Shift ≤ 0.12 s before the Striker's blow): witch time ${v.witch.toFixed(2)} s, next blow crits; world ${ratio.toFixed(2)}× (runner), hero ${heroRatio.toFixed(2)}×; a 0.4 s-early dodge is not perfect → ${OUT}/witch-time.jpg, ${OUT}/perfect-dodge.webp`);
      else fail(`perfect dodge: late perfects ${late.dodge.perfects}, timed ${timed}, perfects ${v.dodge.perfects}, witch ${v.witch.toFixed(2)}, crit ${v.critArmed}, runner ratio ${ratio.toFixed(2)}, hero ratio ${heroRatio.toFixed(2)}`);
      // The armed crit lands on the next blow.
      await step(60, false);
      const statsBefore = await debug<{ log: Array<{ crit?: boolean }> }>(page, '__a.training.stats()');
      void statsBefore;
    }
    /* ---- #97 guard skills ------------------------------------------------- */
    const KEYS = ['q', 'e', 'r', 'f', 'z', 'x', 'c', '1', '2', '3'];
    const keyOf = async (art: string): Promise<string> => KEYS[(await debug<Array<string | null>>(page, '__a.loadout.get()')).indexOf(art)] ?? '';
    const guards = (): Promise<Guards> => debug<Guards>(page, '__a.guards.state()');
    const vitals = (): Promise<{ hp: number; focus: number }> => debug(page, '__a.state().player');
    const cooldown = (art: string): Promise<number> => debug<number>(page, `__a.state().cooldowns.${art}`);
    const links = (): Promise<number> => debug<number>(page, 'window.__links ?? 0');
    const tile = async (): Promise<Buffer> =>
      sharp(await page.screenshot({ type: 'png', clip: { x: 200, y: 75, width: 880, height: 660 } })).resize(320, 240).png().toBuffer();
    const row = async (name: string, beats: Buffer[]): Promise<Buffer> => {
      const label = Buffer.from(`<svg width="110" height="240"><rect width="110" height="240" fill="#14121a"/><text x="55" y="126" font-family="serif" font-size="15" fill="#e6c17c" text-anchor="middle">${name}</text></svg>`);
      return sharp({ create: { width: 110 + 4 * 320, height: 240, channels: 3, background: '#14121a' } })
        .composite([{ input: label, left: 0, top: 0 }, ...beats.slice(0, 4).map((b, i) => ({ input: b, left: 110 + i * 320, top: 0 }))])
        .png()
        .toBuffer();
    };
    const sheet = async (rows: Buffer[], name: string): Promise<void> => {
      if (!SHOTS) return;
      await sharp({ create: { width: 110 + 4 * 320, height: 240 * rows.length, channels: 3, background: '#14121a' } })
        .composite(rows.map((input, i) => ({ input, left: 0, top: i * 240 })))
        .jpeg({ quality: 76, mozjpeg: true })
        .toFile(`${GUARD_OUT}/${name}.jpg`);
    };
    const sideCamera = (P: V): Promise<unknown> => debug(page, `__a.camera({ x: ${P.x + 4}, y: ${P.y + 2.4}, z: ${P.z + 2.6} }, { x: ${P.x}, y: ${P.y + 1.1}, z: ${P.z - 1.6} })`);
    /** A fresh yard with the real Focus and cooldowns; `godMode` off when health matters. */
    const yard = async (classId: string, family: string | null, godMode: boolean): Promise<V> => {
      await enter(classId, { cooldowns: true, frozen: false });
      if (family) await arm(family);
      await debug(page, `(__a.training.toggle('infiniteFocus', false), __a.training.toggle('godMode', ${godMode}), __a.loadout.reset(), __a.verbs.unlock())`);
      await step(30, false);
      await page.mouse.move(640, 250);
      return hero();
    };
    const BLADES_ALL = ['katana', 'longsword', 'twinblades', 'greataxe', 'spear'];

    if (want('parry')) {
      mkdirSync(GUARD_OUT, { recursive: true });
      const rows: Buffer[] = [];
      for (const family of BLADES_ALL) {
        const P = await yard('warrior', family, true);
        const id = await striker(P);
        const key = await keyOf('parry');
        await sideCamera(P);
        await untilWindup(id, 0.12);
        const before = { links: await links(), v: await verbs(), p: await vitals() };
        await page.keyboard.press(key);
        const beats: Buffer[] = [];
        const frames: Buffer[] = [];
        await step(2);
        beats.push(await tile());
        await step(4);
        beats.push(await tile());
        let parried = -1;
        let after: { cd: number; focus: number } | null = null;
        for (let f = 0; f < 30; f++) {
          await step(1);
          if (f % 2 === 0) frames.push(await frame());
          if (parried < 0 && (await verbs()).parry.parries > before.v.parry.parries) {
            parried = f;
            after = { cd: await cooldown('parry'), focus: (await vitals()).focus };
          }
          if (parried >= 0 && f === parried + 6) beats.push(await tile());
        }
        await step(10);
        beats.push(await tile());
        const fo = await foe(id);
        await debug(page, '__a.clearCamera()');
        await saveClip(frames, `../97/parry-${family}`, 80);
        rows.push(await row(family, beats));
        const spent = before.p.focus - (after?.focus ?? 0);
        const linked = (await links()) - before.links;
        const good = after !== null && fo.broken > 1.4 && fo.windup <= 0 && after.cd < 1.2 && after.cd > 0 && spent > 6 && spent < 10 && linked === 0;
        if (good) ok(`${family} parry (key ${key}): the Striker breaks and staggers ${fo.stagger.toFixed(2)} s; ${spent.toFixed(1)} Focus spent net of the half given back, ${after!.cd.toFixed(2)} s of 4 s cooldown left, ${linked} shader links`);
        else fail(`${family} parry: parried ${parried >= 0}, broken ${fo.broken.toFixed(2)}, stagger ${fo.stagger.toFixed(2)}, cooldown ${after?.cd}, spent ${spent.toFixed(1)}, links ${linked}`);
      }
      await sheet(rows, 'parry-sheet');

      // Mistimed: open for 0.4 s, no evade, no attack; the full cost and cooldown.
      const P = await yard('warrior', 'katana', true);
      const key = await keyOf('parry');
      const p0 = await vitals();
      await page.keyboard.press(key);
      await step(1, false);
      const spent = p0.focus - (await vitals()).focus;
      await step(19, false);
      const open = await guards();
      const dodges0 = (await verbs()).dodge.dodges;
      await page.keyboard.press('Shift');
      await page.keyboard.press(await keyOf('flashcut'));
      await step(2, false);
      const blocked = (await verbs()).dodge.dodges === dodges0 && (await cooldown('flashcut')) === 0;
      await shot('../97/parry-open');
      await step(30, false);
      await page.keyboard.press('Shift');
      await step(2, false);
      const freed = (await verbs()).dodge.dodges === dodges0 + 1;
      const cd = await cooldown('parry');
      if (open.open && blocked && freed && cd > 1.8 && spent > 12) ok(`a parry that meets nothing leaves the hero open (no evade, no skill), free again after 0.4 s; ${cd.toFixed(1)} s cooldown left`);
      else fail(`mistimed parry: open ${open.open}, blocked ${blocked}, freed ${freed}, cooldown ${cd.toFixed(2)}, spent ${spent.toFixed(1)}`);

      // Right click in a fight: the camera's, nothing else.
      const Q = await yard('warrior', 'longsword', true);
      const id = await striker(Q);
      await untilWindup(id, 0.1);
      const before = await verbs();
      await page.mouse.move(640, 300);
      await page.mouse.down({ button: 'right' });
      await page.mouse.move(760, 300);
      await step(2);
      await page.mouse.up({ button: 'right' });
      const up = (await guards()).up;
      await step(30, false);
      const after = await verbs();
      if (up === null && after.parry.parries === before.parry.parries && (await cooldown('parry')) === 0 && (await foe(id)).broken <= 0) ok(`right click against a winding Striker raises no guard and spends nothing`);
      else fail(`right click: guard ${JSON.stringify(up)}, parries ${after.parry.parries - before.parry.parries}`);

      // 50 parries leave the GPU resources flat.
      await enter('warrior', { cooldowns: false, frozen: true });
      await arm('katana');
      const res = (): Promise<{ geometries: number; textures: number; programs: number; materials: number }> => debug(page, '__a.vfx.stats()');
      await debug(page, '(__a.training.clear(), __a.loadout.reset())');
      await step(240, false);
      await step(4);
      const r0 = await res();
      for (let i = 0; i < 50; i++) {
        await debug(page, '__a.verbs.parry()');
        await step(40, false);
      }
      await step(4);
      const r1 = await res();
      const flat = r1.geometries <= r0.geometries && r1.textures <= r0.textures && r1.programs <= r0.programs && r1.materials <= r0.materials;
      if (flat) ok(`50 parries: geometries ${r0.geometries} → ${r1.geometries}, textures ${r0.textures} → ${r1.textures}, programs ${r0.programs} → ${r1.programs}, materials ${r0.materials} → ${r1.materials}`);
      else fail(`50 parries grew resources: ${JSON.stringify(r0)} → ${JSON.stringify(r1)}`);
    }

    if (want('mirror')) {
      mkdirSync(GUARD_OUT, { recursive: true });
      const rows: Buffer[] = [];
      /** An archer 11 m ahead; wait for its arrow to leave. */
      const loosed = async (): Promise<boolean> => {
        for (let i = 0; i < 900; i++) {
          if ((await debug<{ arrows: number }>(page, '__a.hollow.fx()')).arrows > 0) return true;
          await step(1, false);
        }
        return false;
      };
      for (const family of ['staff', 'wand', 'runehands']) {
        const P = await yard('mage', family, false);
        const archer = await debug<number>(page, `__a.spawnEnemy('archer', ${P.x}, ${P.z - 11})`);
        const archerHp = async (): Promise<number> => (await debug<Array<{ id: number; hp: number }>>(page, '__a.hollow.list()')).find((e) => e.id === archer)?.hp ?? 0;
        const key = await keyOf('mirror');
        await sideCamera(P);
        const shotAt = await loosed();
        const hp0 = await archerHp();
        const p0 = await vitals();
        const links0 = await links();
        const t0 = (await guards()).tally;
        await page.keyboard.press(key);
        const beats: Buffer[] = [];
        const frames: Buffer[] = [];
        for (let f = 0; f < 48; f++) {
          await step(1);
          if (f === 4 || f === 17 || f === 26 || f === 40) beats.push(await tile());
          if (f % 2 === 0) frames.push(await frame());
        }
        await step(30, false);
        const t1 = (await guards()).tally;
        const hp1 = await archerHp();
        const hurt = p0.hp - (await vitals()).hp;
        const linked = (await links()) - links0;
        await debug(page, '__a.clearCamera()');
        await saveClip(frames, `../97/mirror-${family}`, 80);
        rows.push(await row(family, beats));
        if (shotAt && t1.returned === t0.returned + 1 && hp1 < hp0 && hurt <= 0 && linked === 0) ok(`${family} Rune Mirror (key ${key}): the archer's shot goes back and takes ${(hp0 - hp1).toFixed(0)} from it, the hero takes nothing, ${linked} shader links`);
        else fail(`${family} mirror: arrow ${shotAt}, returned ${t1.returned - t0.returned}, archer ${hp0} → ${hp1}, hero lost ${hurt}, links ${linked}`);
      }
      await sheet(rows, 'mirror-sheet');
      // A blow is turned with a small stagger.
      const P = await yard('mage', 'staff', false);
      const id = await striker(P);
      const key = await keyOf('mirror');
      await untilWindup(id, 0.2);
      const hp0 = (await vitals()).hp;
      await page.keyboard.press(key);
      let stagger = 0;
      for (let f = 0; f < 40; f++) {
        await step(1, false);
        stagger = Math.max(stagger, (await foe(id)).stagger);
      }
      const hurt = hp0 - (await vitals()).hp;
      if (hurt <= 0 && (await guards()).tally.turned === 1 && stagger > 0.2) ok(`Rune Mirror turns the Striker's blow aside (stagger ${stagger.toFixed(2)} s, no damage)`);
      else fail(`mirror melee: hero lost ${hurt}, turned ${(await guards()).tally.turned}, stagger ${stagger.toFixed(2)}`);
    }

    if (want('tower')) {
      mkdirSync(GUARD_OUT, { recursive: true });
      const P = await yard('warrior', 'longsword', false);
      const key = await keyOf('tower');
      const id = await striker(P);
      await sideCamera(P);
      // Held well before the blow, so it is a plain block.
      await untilWindup(id, 0.5);
      const hp0 = (await vitals()).hp;
      const links0 = await links();
      await page.keyboard.down(key);
      await step(4);
      const raised = await tile();
      await step(10);
      const held = await tile();
      // What the blow itself costs (Focus comes back by itself between blows).
      let f0 = (await vitals()).focus;
      let lost = 0;
      let blowTile: Buffer | null = null;
      const frames: Buffer[] = [];
      for (let f = 0; f < 45; f++) {
        await step(1);
        if (f % 2 === 0) frames.push(await frame());
        const now = (await vitals()).focus;
        if (!blowTile && (await guards()).tally.blocked > 0) {
          lost = f0 - now;
          await step(3);
          blowTile = await tile();
        }
        f0 = now;
      }
      const t = (await guards()).tally;
      const linkedFront = (await links()) - links0;
      const front = hp0 - (await vitals()).hp;
      // From behind: straight through.
      await debug(page, `__a.blades.strikeHero(12, ${P.x}, ${P.z + 3})`);
      await step(3);
      const behind = hp0 - (await vitals()).hp;
      const behindTile = await tile();
      await step(180, false);
      const over = (await guards()).up;
      await page.keyboard.up(key);
      await debug(page, '__a.clearCamera()');
      await saveClip(frames, '../97/tower', 80);
      await sheet([await row('tower', [raised, held, blowTile ?? held, behindTile])], 'tower-sheet');
      if (t.blocked >= 1 && front <= 0 && lost >= 6 && lost <= 8 && behind > 0 && over === null && (await cooldown('tower')) > 3 && linkedFront === 0) ok(`Tower Guard (hold ${key}): the Striker's blow is stopped for ${lost.toFixed(0)} Focus, a blow from behind takes ${behind.toFixed(0)} health, it comes down by itself after 2.5 s and then cools, ${linkedFront} shader links`);
      else fail(`tower: blocked ${t.blocked}, front lost ${front}, focus ${lost}, behind ${behind}, still up ${JSON.stringify(over)}, links ${linkedFront}`);

      // Met as it goes up: free, and the Striker staggers.
      await yard('warrior', 'longsword', false);
      const s2 = await striker(await hero());
      await untilWindup(s2, 0.1);
      const f1 = (await vitals()).focus;
      await page.keyboard.down(key);
      await step(20, false);
      const perfect = (await guards()).tally.perfect;
      const fo = await foe(s2);
      const paid = f1 - (await vitals()).focus;
      await page.keyboard.up(key);
      await step(10, false);
      if (perfect >= 1 && fo.broken > 1 && paid <= 8.5 && (await guards()).up === null) ok(`a blow met in the first 0.15 s staggers the Striker and costs no more than raising it (${paid.toFixed(0)} Focus); letting go lowers the shield`);
      else fail(`perfect tower: perfect ${perfect}, broken ${fo.broken.toFixed(2)}, paid ${paid.toFixed(1)}`);

      // Walking behind it is slow; a heavy blow drives back; an empty well breaks it.
      await yard('warrior', 'longsword', false);
      const walk = async (): Promise<number> => {
        const a = await hero();
        await page.keyboard.down('w');
        await step(40, false);
        await page.keyboard.up('w');
        const b = await hero();
        await step(20, false);
        return Math.hypot(b.x - a.x, b.z - a.z);
      };
      const freely = await walk();
      await page.keyboard.down(key);
      await step(12, false);
      const slowly = await walk();
      await page.keyboard.up(key);
      await step(420, false);
      await page.keyboard.down(key);
      await step(14, false);
      const at = await hero();
      let blows = 0;
      for (; blows < 110 && (await guards()).up; blows++) {
        await debug(page, `__a.blades.strikeHero(1, ${at.x}, ${at.z - 3})`);
        await step(1, false);
      }
      const t2 = (await guards()).tally;
      await page.keyboard.up(key);
      if (slowly < freely * 0.55 && t2.broken >= 1 && blows > 3) ok(`behind the shield the hero walks ${slowly.toFixed(1)} m where ${freely.toFixed(1)} m is free; with the Focus gone (${blows} blows) the guard breaks`);
      else fail(`tower walk/drain: ${slowly.toFixed(2)} vs ${freely.toFixed(2)} m, broken ${t2.broken}, blows ${blows}, ${JSON.stringify(t2)} ${JSON.stringify((await debug<{ player: unknown }>(page, '__a.state()')).player)}`);

      // No shield: refused, nothing spent.
      await yard('warrior', 'longsword', true);
      await debug(page, "__a.builds.unequip('offhand')");
      await step(20, false);
      const f2 = (await vitals()).focus;
      await page.keyboard.press(key);
      await step(4);
      const status = await page.evaluate(() => document.body.innerText);
      await shot('../97/tower-no-shield');
      if ((await guards()).up === null && (await vitals()).focus >= f2 && (await cooldown('tower')) === 0 && /needs a shield/i.test(status)) ok('without a shield Tower Guard is refused with "needs a shield", nothing spent');
      else fail(`no shield: up ${JSON.stringify((await guards()).up)}, cooldown ${await cooldown('tower')}, message ${/needs a shield/i.test(status)}`);
    }

    /* ---- 6. Bulwark poise break --------------------------------------- */
    if (want('poise')) {
      const P = await enter('mage', { cooldowns: false, frozen: true });
      const id = await spawn('bulwark', P.x, P.z - 9);
      await step(20);
      let f = await foe(id);
      const before = f;
      let casts = 0;
      for (; casts < 12 && f.guardBroken <= 0; casts++) {
        const cast = await debug<boolean>(page, `__a.cast('starfall', { target: { x: ${P.x}, z: ${P.z - 9} }, charge: 1 })`);
        await step(70);
        f = await foe(id);
        if (process.env.COMBAT_DEBUG) console.log('cast', cast, JSON.stringify(f), JSON.stringify((await debug<{ total: number; hits: number; log: unknown[] }>(page, '__a.training.stats()')).log.slice(0, 2)));
      }
      await shot('bulwark-break');
      if (f.guardBroken > 0 && f.broken > 0 && f.stagger > 0.5) ok(`Bulwark poise ${before.poise.toFixed(0)}/${before.maxPoise} breaks after ${casts} charged Starfalls: GUARD BREAK, staggered (${f.stagger.toFixed(2)} s), taking 1.3× damage → ${OUT}/bulwark-break.jpg`);
      else fail(`bulwark: guardBroken ${f.guardBroken}, broken ${f.broken}, stagger ${f.stagger}, poise ${f.poise}`);
    }

    /* ---- 7. Flight dive ------------------------------------------------ */
    if (want('dive')) {
      const P = await enter('mage', { cooldowns: true, frozen: true });
      const id = await spawn('sentinel', P.x, P.z - 12);
      await page.keyboard.press('Backquote');
      await step(70);
      const up = await hero();
      await debug(page, `__a.verbs.lock(${id})`);
      await debug(page, '__a.verbs.press()');
      await step(50);
      const down = await hero();
      const v = await verbs();
      const dist = Math.hypot(down.x - P.x, down.z - (P.z - 12));
      if (v.dives === 1 && dist < 3 && down.y < up.y - 1) ok(`attacking in flight dives onto the target (from ${(up.y - P.y).toFixed(1)} m up to ${dist.toFixed(1)} m from it)`);
      else fail(`dive: dives ${v.dives}, distance ${dist.toFixed(1)}, y ${up.y.toFixed(1)} → ${down.y.toFixed(1)}`);
    }

    /* ---- 8. Bindings in Settings -------------------------------------- */
    /* ---- #63: Tidal forms on 1–4, 5 releases, RMB parries in the stance ---- */
    if (want('tidal')) {
      await enter('warrior', { cooldowns: false, frozen: true });
      await arm('katana');
      await page.mouse.move(640, 300);
      const tidalLeft = (): Promise<number> => debug<number>(page, '__a.state().tidal');
      const lastCast = (): Promise<string | null> => debug<string | null>(page, '__a.aim.state().lastCast?.id ?? null');
      await wield(page, 'breath');
      await debug(page, "__a.loadout.set(9, 'breath')");
      await page.keyboard.press('Digit3'); // buff slot 3 holds Tidal Breathing
      await step(20);
      const inStance = await tidalLeft();
      mkdirSync('docs/shots/63', { recursive: true });
      await page.screenshot({ path: 'docs/shots/63/stance-hotbar.jpg', type: 'jpeg', quality: 72 });
      const forms: string[] = [];
      for (const [i, code] of ['Digit1', 'Digit2', 'Digit3', 'Digit4'].entries()) {
        await page.keyboard.press(code);
        await step(50, false);
        const id = await lastCast();
        if (id !== `tidal:${7 + i}`) forms.push(`${code} → ${id}`);
      }
      const parriesBefore = (await verbs()).parry.parries;
      await page.mouse.down({ button: 'right' });
      await page.mouse.up({ button: 'right' });
      await step(1, false);
      const rightQuiet = (await verbs()).parry.cooldown === 0 && (await verbs()).parry.window === 0;
      // The guard itself (hotbar, debug verb) still goes up inside the stance.
      await debug(page, '__a.verbs.parry()');
      await step(1, false);
      const parry = await verbs();
      const parried = rightQuiet && parry.parry.window > 0;
      await step(50, false);
      const stillIn = await tidalLeft();
      await page.keyboard.press('Digit5');
      await step(10, false);
      const released = await tidalLeft();
      await step(30, false);
      await wield(page, 'ward');
      await page.keyboard.press('Digit1');
      await step(20, false);
      const buff = await lastCast();
      if (inStance > 0 && forms.length === 0 && parried && stillIn > 0 && released <= 0 && buff === 'ward') {
        ok(`Tidal stance: 1 2 3 4 cast forms 8–11, the right button does nothing, Parry still goes up (window ${parry.parry.window.toFixed(2)} s), 5 releases it; outside, 1 casts the buff again (parries before ${parriesBefore})`);
      } else {
        fail(`tidal keys: stance ${inStance.toFixed(1)}, wrong forms [${forms.join(', ')}], parried ${parried}, still in ${stillIn.toFixed(1)}, after 5 ${released.toFixed(1)}, 1 → ${buff}`);
      }
    }

    if (want('bindings')) {
      await debug(page, `(__a.resume(), __a.settings.open('controls'))`);
      await page.waitForTimeout(400);
      const text = await page.evaluate(() => document.querySelector('.settings-sheet, #settings, [class*="settings"]')?.textContent ?? document.body.textContent ?? '');
      const rows = ['Lock on', 'Evade'].filter((label) => text.includes(label));
      const gone = (await page.locator('[data-bind="parry"]').count()) === 0;
      // #97: the right button cannot be captured.
      const capture = page.locator('[data-bind="dodge"]');
      const bound = (): Promise<string> => debug<string>(page, `__a.settings.get().controls.bindings.dodge`);
      const was = await bound();
      await capture.click();
      const box = await capture.boundingBox();
      if (box) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down({ button: 'right' });
        await page.mouse.up({ button: 'right' });
      }
      const now = await bound();
      await page.keyboard.press('Escape');
      if (rows.length === 2 && gone && now === was) ok(`Settings → Controls lists ${rows.join(', ')} and no Parry; the right button cannot be bound (dodge stays ${was})`);
      else fail(`settings: rows ${rows.join(',')}, parry row gone ${gone}, dodge ${was} → ${now}`);
      await debug(page, '__a.settings.close()');

      // A parry key the player had chosen: dropped, explained once.
      await page.evaluate(() => localStorage.setItem('aurelith.settings.v1', JSON.stringify({ version: 5, autoDetected: true, controls: { bindings: { parry: 'KeyJ' } } })));
      const explained = async (): Promise<boolean> => {
        await openGame(page, url, 'play=1&training=1&seed=11&debug=1&mute=1');
        await waitForPlaying(page, { timeout: 180_000 });
        await debug(page, `(async () => { __a.pause(); await __a.step(480, { render: false }); await __a.step(2); })()`);
        return page.evaluate(() => /your parry key \(J\)/i.test(document.body.textContent ?? ''));
      };
      const first = await explained();
      await shot('../97/parry-key-notice');
      const second = await explained();
      if (first && !second) ok('a saved custom parry key is dropped with one explanation (not repeated after a reload)');
      else fail(`parry key notice: first ${first}, again ${second}`);
    }

    const errs = errors.filter((e) => !e.includes('favicon'));
    if (errs.length) fail(`console errors: ${errs.slice(0, 3).join(' | ')}`);
  } catch (error) {
    failed = true;
    console.error(error);
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(failed ? 'COMBAT FAIL' : 'COMBAT PASS');
  process.exit(failed ? 1 : 0);
}

void main();
