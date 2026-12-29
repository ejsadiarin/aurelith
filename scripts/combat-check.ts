/**
 * Action-combat verbs check (#15), production preview, GPU, Training Grounds:
 *  - #103 lock-on by mouse: middle click on every dummy type with the reticle, switches on another, lets go on the
 *    locked one or empty ground, the wheel zooms; one click only marks, a double click locks, closes in and keeps
 *    attacking; Tab does nothing and focus stays; with the setting on the camera frames a target 90° off
 *  - #86 basic attacks: per weapon family a real click → attack-move; every
 *    non-crit swing deals the same damage; swings rotate with no immediate
 *    repeat; hits per second rank twin blades and katana > longsword > spear >
 *    staff; a press during cooldown is buffered
 *  - #69/#103 the attack key (V), per weapon: with no lock one blow the way the hero faces (cursor behind: no turn),
 *    an unmarked Hollow ahead is hit and not selected, a hold only shows the reach ring, mashing is paced by the
 *    cooldown; locked turns and hits or runs in and keeps hitting, held 3 s = the cooldown's count, dive in flight;
 *    WASD, Space, Shift, a skill, a lock switch and a click stop it; Tidal stance and resting stance
 *  - #87 one evade: double-tapping a direction does nothing; Shift (and Alt)
 *    carry every family the same distance (±5 cm); blades rotate their evades
 *  - a perfect dodge (Shift within 0.12 s of a Striker blow) starts witch time:
 *    the world runs at 0.3× while the hero runs at 1×, next blow crits; a late
 *    dodge is not perfect
 *  - #97 guard skills (`parry,mirror,tower`): Parry with the real key on every blade (timed, mistimed, no shader
 *    links, resources flat over 50), right click raises nothing; Rune Mirror returns an archer's shot and turns a
 *    blow; Tower Guard stops the front and not the back, costs Focus, walks slowly, is refused without a shield.
 *    Sheets and clips → docs/shots/97/
 *  - #104 the new defences (`wards`): Halo Lattice, Cloister, Rainveil, Rimeguard, Galewheel: what each stops, what beats
 *    it, what storm, frost, fire and stone make of it
 *  - #63 Tidal keys: in the stance 1 2 3 4 cast forms 8–11, the right button
 *    does nothing, 5 releases; outside it 1 is the buff slot again
 *  - a Bulwark's poise break staggers it (visible, 1.3× damage taken)
 *  - attacking in flight dives onto the target
 *  - Lock on (no key) / Evade rows in Settings → Controls, no Parry; a custom parry key is explained once
 *  Shots + clips → docs/shots/15/
 *
 *   npm run combat:check     # previews dist/ (run `npm run build` first)
 */
import { KEY, SLOT_CODES } from './lib/keys';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { GUARDS } from '../src/combat/guards';
import { isGuard } from '../src/game/loadout';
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
    await debug(page, '__a.builds.plain(true)');
    // A click marks and walks, a double click locks on: the mode that is a setting since #228 (`small-check` has the other).
    await debug(page, "__a.settings.set('controls.clickToMove', true)");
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
    await debug(page, '__a.builds.plain(true)');

    /* ---- 1. Lock-on ---------------------------------------------------- */
    if (want('lock')) {
      const P = await enter('warrior', { cooldowns: true, frozen: true });
      const types = ['sentinel', 'runner', 'striker', 'bulwark', 'colossus', 'swarm', 'flyer'];
      const locked: string[] = [];
      /** The screen point of a Hollow's middle. */
      const at = async (id: number): Promise<{ clientX: number; clientY: number }> => {
        // (A flyer's position is its hovering body.)
        const p = await debug<V>(page, `(() => { const e = __a.state().enemies.find((e) => e.id === ${id}); return { x: e.pos.x, y: e.pos.y, z: e.pos.z }; })()`);
        const s = await project(p.x, p.y + 1, p.z);
        if (process.env.LOCK_DEBUG) console.log(id, JSON.stringify(p), JSON.stringify(s));
        if (!s) throw new Error(`enemy ${id} is off screen`);
        return s;
      };
      const middle = async (s: { clientX: number; clientY: number }): Promise<number | null> => {
        await page.mouse.click(s.clientX, s.clientY, { button: 'middle' });
        await step(2);
        return (await verbs()).lock;
      };
      const reticle = (): Promise<boolean> =>
        page.evaluate(() => {
          const el = document.querySelector<HTMLElement>('.lock-reticle');
          return Boolean(el && !el.hidden);
        });
      /** Open ground, well clear of any dummy and of the HUD. */
      const empty = { clientX: 180, clientY: 400 };
      for (const type of types) {
        await debug(page, '(__a.training.clear(), __a.verbs.unlock())');
        // The flyer hovers 8 m up: farther off, so it is on screen.
        const ids = await debug<number[]>(page, `__a.training.spawn('${type}', ${P.x + 1.5}, ${P.z - (type === 'flyer' ? 18 : 9)})`);
        await step(10);
        const lock = await middle(await at(ids[0]));
        const shown = await reticle();
        if (lock !== null && ids.includes(lock) && shown) locked.push(type);
        else fail(`lock-on ${type}: lock ${lock} (ids ${ids.join(',')}), reticle ${shown}`);
        if (type === 'colossus') await shot('lock-reticle');
      }
      if (locked.length === types.length) ok(`middle click locks every dummy type: ${locked.join(', ')}; reticle shown → ${OUT}/lock-reticle.jpg`);

      // Middle click switches, lets go on the locked one and on empty ground; the wheel rests (#229).
      await debug(page, '(__a.training.clear(), __a.verbs.unlock())');
      const a = await spawn('sentinel', P.x - 5, P.z - 10);
      const b = await spawn('sentinel', P.x, P.z - 10);
      await spawn('sentinel', P.x + 5, P.z - 10);
      await step(6);
      const first = await middle(await at(a));
      await step(60);
      const switched = await middle(await at(b));
      await step(60);
      const zoomed = (): Promise<number> => debug<number>(page, '__a.cameraState().chosen');
      const away = await zoomed();
      await page.mouse.move(640, 360);
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(60);
      await step(2);
      const further = await zoomed();
      const wheeled = (await verbs()).lock;
      const same = await middle(await at(b));
      await step(30);
      await middle(await at(b));
      await step(60);
      const ground = await middle(empty);
      // #246: with no fight on, empty ground takes nobody: the click locks the view, the next lets it go.
      const nobody = await middle(empty);
      await middle(empty);
      if (first === a && switched === b && wheeled === b && further === away && same === null && ground === null && nobody === null) {
        ok(`middle click locks ${a}, switches to ${b}, lets go on it and on empty ground, takes nobody there; the wheel rests on it`);
      } else fail(`middle: ${first} → ${switched}, wheel ${wheeled} (${away} → ${further} m), same ${same}, ground ${ground}, then ${nobody}`);

      // In a crowd a click beside another Hollow lets go too, and nothing stays marked.
      await debug(page, '__a.verbs.unlock()');
      await middle(await at(a));
      await step(60);
      const beside = await at(b);
      const crowd = await middle({ clientX: beside.clientX + 40, clientY: beside.clientY });
      const left = (await verbs()).selected;
      if (crowd === null && left === null) ok('middle click beside another Hollow lets go of the lock, and the mark goes with it');
      else fail(`middle click in a crowd: lock ${crowd}, still marked ${left}`);

      // Tab: no lock, no cycle, and focus doesn't move.
      await debug(page, '__a.verbs.unlock()');
      const focused = (): Promise<string> => page.evaluate(() => `${document.activeElement?.tagName}.${document.activeElement?.className}`);
      const was = await focused();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      await step(4);
      const tabbed = (await verbs()).lock;
      const is = await focused();
      if (tabbed === null && is === was) ok(`Tab locks nothing and leaves focus on ${was}`);
      else fail(`Tab: lock ${tabbed}, focus ${was} → ${is}`);

      // One click marks and no more; a double click locks, closes in and keeps attacking.
      await debug(page, `(__a.training.clear(), __a.teleport(${P.x}, ${P.z}), __a.arts.face(Math.PI), __a.training.toggle('noCooldowns', false))`);
      await step(30);
      const far = await spawn('sentinel', P.x + 4, P.z - 12);
      await step(20);
      const spot = await at(far);
      await page.mouse.click(spot.clientX, spot.clientY);
      await step(60);
      const marked = await debug<{ lock: number | null; selected: number | null; swings: number; chase: boolean; facing: number }>(page, `(() => {
        const v = __a.verbs.state();
        return { lock: v.lock, selected: v.selected, swings: v.attack.swings, chase: __a.aim.state().chase.active, facing: __a.state().locomotion.facing };
      })()`);
      const stood = await hero();
      const moved = Math.hypot(stood.x - P.x, stood.z - P.z);
      if (marked.selected === far && marked.lock === null && !marked.chase && moved < 0.05 && Math.abs(Math.abs(marked.facing) - Math.PI) < 0.05) ok('one click marks the Hollow: no lock, no step, no turn');
      else fail(`single click: ${JSON.stringify(marked)}, moved ${moved.toFixed(2)}`);
      await shot('mark');
      await page.waitForTimeout(500);
      await page.mouse.dblclick(spot.clientX, spot.clientY);
      await step(2);
      const started = await debug<boolean>(page, '__a.aim.state().chase.active');
      const lockedOn = (await verbs()).lock;
      await debug(page, '__a.training.resetStats()');
      await step(330, false);
      const hits = await debug<number>(page, '__a.training.stats().hits');
      const end = await hero();
      const reach = await debug<number>(page, '__a.aim.state().chase.reach');
      const gapNow = Math.hypot(end.x - (P.x + 4), end.z - (P.z - 12));
      if (lockedOn === far && started && hits >= 3 && gapNow <= reach + 0.1) ok(`a double click locks on, runs in to ${gapNow.toFixed(1)} m and keeps attacking (${hits} blows)`);
      else fail(`double click: lock ${lockedOn}, chase ${started}, hits ${hits}, gap ${gapNow.toFixed(1)} (reach ${reach})`);
      await debug(page, `(__a.verbs.unlock(), __a.teleport(${P.x}, ${P.z}), __a.training.clear())`);
      await step(60);

      // #178: with the setting on, the camera turns to frame a target 90° to the right (off by default: mark-check).
      await debug(page, `__a.settings.set('controls.cameraFollowsMark', true)`);
      await debug(page, '__a.training.clear()');
      const side = await spawn('sentinel', P.x + 13, P.z);
      await step(4);
      await debug(page, `__a.verbs.lock(${side})`);
      await step(90);
      const s = await project(P.x + 13, P.y + 1.2, P.z);
      if (s && s.clientX > 1280 * 0.15 && s.clientX < 1280 * 0.85) ok(`lock framing: a target 90° off swings into frame (screen x ${Math.round(s.clientX)} of 1280)`);
      else fail(`lock framing: target at ${s ? Math.round(s.clientX) : 'off-screen'}`);
      await shot('lock-framing');
      await debug(page, `(__a.verbs.unlock(), __a.settings.set('controls.cameraFollowsMark', false))`);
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
        // Real double click on the dummy: lock, and attack-move keeps swinging on cooldown.
        await page.mouse.dblclick(s.clientX, s.clientY);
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

    /* ---- 2b. The attack key (#69) ------------------------------------- */
    if (want('attack')) {
      interface Now { swings: number; held: boolean; lock: number | null; selected: number | null; hits: number; facing: number; chase: boolean; ring: boolean; resonance: number; mastery: string; focus: number; bolt: number; dives: number }
      const now = (): Promise<Now> => debug<Now>(page, `(() => {
        const v = __a.verbs.state(), st = __a.state(), b = __a.builds.state();
        return { swings: v.attack.swings, held: v.attack.held, lock: v.lock, selected: v.selected, dives: v.dives,
          hits: __a.training.stats().hits, facing: st.locomotion.facing, focus: st.player.focus, bolt: st.cooldowns.bolt ?? 0,
          chase: __a.aim.state().chase.active, ring: __a.aim.state().chase.ring, resonance: __a.ultimate.state().resonance, mastery: JSON.stringify(b.masteryXp) };
      })()`);
      const off = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
      const over = async (x: number, y: number, z: number): Promise<void> => {
        const s = await project(x, y, z);
        if (!s) throw new Error(`(${x}, ${z}) is off screen`);
        await page.mouse.move(s.clientX, s.clientY);
      };
      const tap = async (): Promise<void> => {
        await page.keyboard.press('v');
      };
      /** `frames` fixed steps in the page; the frames on which a new swing started. */
      const swingFrames = (frames: number): Promise<number[]> =>
        debug<number[]>(page, `(async () => {
          const at = [];
          let n = __a.verbs.state().attack.swings;
          for (let f = 0; f < ${frames}; f++) {
            await __a.step(1, { render: false });
            const m = __a.verbs.state().attack.swings;
            if (m > n) at.push(f);
            n = m;
          }
          return at;
        })()`);
      for (const family of FAMILIES) {
        const melee = MELEE.has(family);
        const P = await enter(melee ? 'warrior' : family === 'bow' ? 'ranger' : 'mage', { cooldowns: true, frozen: true });
        await arm(family);
        await debug(page, '(__a.training.reset(), __a.training.clear(), __a.teleport(0, 30), __a.arts.face(Math.PI))');
        await step(90, false);
        const bad: string[] = [];
        const near = melee ? 3.2 : 6;

        // Into the air: the way the hero faces (−z), with the cursor behind on the right. No turn.
        await over(P.x + 4, P.y, P.z + 4);
        const air0 = await now();
        await tap();
        await step(2);
        const turned = await now();
        await step(90, false);
        const air1 = await now();
        if (air1.swings !== air0.swings + 1) bad.push(`air: ${air1.swings - air0.swings} swings`);
        if (off(turned.facing, Math.PI) > 0.05 || off(air1.facing, Math.PI) > 0.05) bad.push(`air: faces ${turned.facing.toFixed(2)} then ${air1.facing.toFixed(2)}, not ahead`);
        if (air1.selected !== null || air1.lock !== null || air1.chase || air1.held || air1.ring) bad.push(`air: selected ${air1.selected}, lock ${air1.lock}, chase ${air1.chase}, held ${air1.held}, ring ${air1.ring}`);
        if (air1.hits !== air0.hits || air1.resonance !== air0.resonance || air1.mastery !== air0.mastery || air1.focus < air0.focus) bad.push(`air: hits ${air1.hits - air0.hits}, resonance ${air0.resonance}→${air1.resonance}, mastery ${air0.mastery}→${air1.mastery}, focus ${air0.focus}→${air1.focus}`);

        // A Hollow behind, under the cursor, is left alone; one ahead is hit, and not selected.
        await spawn('sentinel', P.x, P.z + near);
        await step(20, false);
        await over(P.x, P.y + 1.1, P.z + near);
        const behind0 = await now();
        await tap();
        await step(90, false);
        const behind1 = await now();
        if (behind1.hits !== behind0.hits || off(behind1.facing, Math.PI) > 0.05) bad.push(`behind: hits ${behind1.hits - behind0.hits}, facing ${behind1.facing.toFixed(2)}`);
        const id = await spawn('sentinel', P.x, P.z - near);
        await step(20, false);
        const free0 = await now();
        await tap();
        await step(90, false);
        const free1 = await now();
        if (free1.hits <= free0.hits || free1.selected !== null || free1.lock !== null) bad.push(`ahead: hits ${free1.hits - free0.hits}, selected ${free1.selected}`);

        // Held with no lock: the one blow, then after 0.2 s the reach ring and nothing more.
        const held0 = (await now()).swings;
        await page.keyboard.down('v');
        const pressed = (await now()).swings - held0;
        await step(6, false);
        const early = (await now()).ring;
        await step(12, false);
        const late = (await now()).ring;
        if (family === 'longsword') await shot('hold-ring');
        const extra = (await swingFrames(160)).length;
        await page.keyboard.up('v');
        await step(60, false);
        const let_go = await now();
        if (pressed !== 1 || early || !late || extra !== 0 || let_go.ring) bad.push(`hold, no lock: ${pressed} at the press, ring at 0.1 s ${early}, at 0.3 s ${late}, ${extra} more swings, ring after ${let_go.ring}`);

        // Locked (middle of the Hollow ahead) and in range: turns and hits.
        await debug(page, `(__a.verbs.lock(${id}), __a.arts.face(0))`);
        await step(4, false);
        const in0 = await now();
        await tap();
        await step(2);
        const inTurn = await now();
        await step(90, false);
        const in1 = await now();
        if (in0.lock !== id || in1.hits <= in0.hits || off(inTurn.facing, Math.PI) > 0.25 || in1.chase) bad.push(`locked: lock ${in0.lock}, hits ${in1.hits - in0.hits}, facing ${inTurn.facing.toFixed(2)}, chase ${in1.chase}`);

        // Held for 3 s at the lock: exactly what the cooldown allows.
        const lockHeld0 = (await now()).swings;
        await page.keyboard.down('v');
        // The press itself swings, before any step.
        const lockPressed = (await now()).swings - lockHeld0;
        const cooldown = (await now()).bolt;
        const at = [0, ...(await swingFrames(180)).map((f) => f + 1)].filter((f) => f < 180);
        await page.keyboard.up('v');
        const gaps = at.slice(1).map((f, i) => f - at[i]);
        const gap = Math.round(cooldown * 60);
        // The twin longswords' tempo (#83) brings each next swing sooner, by up to 15 %.
        const least = family === 'twinblades' ? Math.floor(gap * 0.85) : gap - 1;
        const allowed = Math.floor(179 / Math.max(...gaps)) + 1;
        if (lockPressed !== 1 || gaps.some((g) => g < least || g > gap + 2) || (family === 'twinblades' ? at.length < allowed : at.length !== allowed)) bad.push(`hold: swings at ${at.join(',')} (cooldown ${cooldown.toFixed(2)} s)`);
        await step(60, false);
        if ((await swingFrames(60)).length) bad.push('hold: keeps attacking after the key is up');

        // Mashing with no lock: paced by the weapon.
        await debug(page, '__a.verbs.unlock()');
        await step(90, false);
        let mashed = 0;
        for (let i = 0; i < 30; i++) {
          const before = (await now()).swings;
          await tap();
          mashed += (await now()).swings - before;
          mashed += (await swingFrames(6)).length;
        }
        if (mashed > at.length + 1 || mashed < at.length - 3) bad.push(`mash: ${mashed} swings against ${at.length} held`);
        await step(90, false);

        // Locked and out of reach: runs, hits, keeps hitting.
        await debug(page, '__a.verbs.unlock()');
        await debug(page, '__a.training.clear()');
        const reach = await debug<number>(page, '__a.aim.state().chase.reach');
        const far = reach + 6;
        const target = await spawn('sentinel', P.x, P.z - far);
        await step(20, false);
        await debug(page, `__a.verbs.lock(${target})`);
        const run0 = await now();
        await tap();
        await step(2, false);
        const running = await now();
        await step(330, false);
        const run1 = await now();
        const stand = await hero();
        const gapNow = Math.hypot(stand.x - P.x, stand.z - (P.z - far));
        if (!running.chase || run1.hits < run0.hits + 2 || gapNow > reach + 0.1) bad.push(`run: chase ${running.chase}, hits ${run1.hits - run0.hits}, ${gapNow.toFixed(1)} m off (reach ${reach})`);

        // In flight: the dive strike.
        await debug(page, '(__a.verbs.unlock(), __a.teleport(0, 30), __a.training.clear())');
        await page.keyboard.press('s');
        const below = await spawn('sentinel', P.x, P.z - 12);
        await step(90, false);
        await page.keyboard.press('KeyO');
        await step(70, false);
        await debug(page, `__a.verbs.lock(${below})`);
        const dive0 = await now();
        await tap();
        await step(60, false);
        if ((await now()).dives !== dive0.dives + 1) bad.push('flight: no dive strike');

        if (bad.length === 0) ok(`attack key, ${family}: one blow ahead with the cursor behind (free); hits an unmarked Hollow ahead; a hold only shows the ring; locked turns and hits; runs ${far.toFixed(0)} m and keeps hitting; held 3 s = ${at.length} swings at ${cooldown.toFixed(2)} s; mashed ${mashed}; dives in flight`);
        else fail(`attack key, ${family}: ${bad.join('; ')}`);
      }

      // Everything that stops the run and the held key, within one frame.
      for (const family of ['longsword', 'staff']) {
        const P = await enter(family === 'staff' ? 'mage' : 'warrior', { cooldowns: true, frozen: true });
        await arm(family);
        const stops: string[] = [];
        const bad: string[] = [];
        for (const stop of ['w', 'a', 's', 'd', 'Space', 'Shift', 'q', 'switch', 'click'] as const) {
          await debug(page, `(__a.verbs.unlock(), __a.training.clear(), __a.teleport(0, 30), __a.arts.face(Math.PI))`);
          await step(150, false);
          const a = await spawn('sentinel', P.x, P.z - 18);
          const b = await spawn('sentinel', P.x + 5, P.z - 16);
          await step(10, false);
          await debug(page, `__a.verbs.lock(${a})`);
          await page.keyboard.down('v');
          await step(10, false);
          const before = await now();
          if (stop === 'click') await page.mouse.click(900, 600);
          else if (stop === 'switch') {
            const s = await debug<{ clientX: number; clientY: number }>(page, `(() => { const p = __a.state().enemies.find((e) => e.id === ${b}).pos; return __a.aim.project(p.x, p.y + 1, p.z); })()`);
            await page.mouse.click(s.clientX, s.clientY, { button: 'middle' });
          } else await page.keyboard.down(stop);
          await step(1, false);
          const after = await now();
          if (stop !== 'click' && stop !== 'switch') await page.keyboard.up(stop);
          await page.keyboard.up('v');
          // Put an armed skill away (Escape with nothing to cancel opens the journal).
          if (await debug<boolean>(page, '__a.aim.state().aiming !== null')) await page.keyboard.press('Escape');
          if (before.chase && before.held && !after.chase && !after.held) stops.push(stop);
          else bad.push(`${stop}: before chase ${before.chase} held ${before.held}, after chase ${after.chase} held ${after.held}`);
        }
        if (bad.length === 0) ok(`${family}: ${stops.join(', ')} each end the run and the held attack within one frame`);
        else fail(`${family} stops: ${bad.join('; ')}`);
      }

      // In the Tidal stance, and from the resting stance.
      await enter('mage', { cooldowns: false, frozen: true });
      await wield(page, 'breath');
      await debug(page, "__a.loadout.set(9, 'breath')");
      await page.keyboard.press(KEY.buff3);
      await step(30, false);
      const tidal = await debug<number>(page, '__a.state().tidal');
      const t0 = await now();
      await tap();
      await step(30, false);
      const t1 = await now();
      await enter('warrior', { cooldowns: true, frozen: true });
      await arm('longsword');
      await debug(page, "__a.stance.force('rest', true)");
      await step(4, false);
      const rested = await debug<string>(page, '__a.stance.state().state');
      const r0 = await now();
      await tap();
      await step(1, false);
      const r1 = await now();
      await step(8, false);
      const drawn = await debug<string>(page, '__a.stance.state().state');
      if (tidal > 0 && t1.swings === t0.swings + 1 && rested === 'rest' && r1.swings === r0.swings + 1 && drawn === 'ready') ok('V attacks in the Tidal stance, and draws from rest straight into the first swing');
      else fail(`tidal ${tidal.toFixed(1)} s, swings ${t1.swings - t0.swings}; rest ${rested} → ${drawn}, swings ${r1.swings - r0.swings}`);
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
          await step(130, false);
          const from = await hero();
          await page.keyboard.press(key);
          await step(130, false);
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
      // Both at a full run: the way up to it is no part of the comparison.
      await page.keyboard.down('w');
      await step(18);
      const r0 = await runnerPos();
      const h0 = await hero();
      await step(12);
      const r1 = await runnerPos();
      const h1 = await hero();
      for (let f = 0; f < 8; f++) {
        await step(3);
        frames.push(await frame());
      }
      await page.keyboard.up('w');
      await step(90, false);
      await page.keyboard.down('w');
      await step(18);
      const r2 = await runnerPos();
      const h2 = await hero();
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
    const keyOf = async (art: string): Promise<string> => SLOT_CODES[(await debug<Array<string | null>>(page, '__a.loadout.get()')).indexOf(art)] ?? '';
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
    let guardArt: string | null = null;
    const yard = async (classId: string, family: string | null, godMode: boolean): Promise<V> => {
      await enter(classId, { cooldowns: true, frozen: false });
      // The longsword comes with its shield.
      if (family) await debug(page, `__a.builds.wield('${family}')`);
      await debug(page, `(__a.training.toggle('infiniteFocus', false), __a.training.toggle('godMode', ${godMode}), __a.loadout.reset(), __a.verbs.unlock())`);
      if (guardArt) await debug(page, `__a.loadout.set(${isGuard(guardArt) ? 6 : 1}, '${guardArt}')`);
      await step(30, false);
      await page.mouse.move(640, 250);
      return hero();
    };

    if (want('parry')) {
      mkdirSync(GUARD_OUT, { recursive: true });
      const rows: Buffer[] = [];
      const { parry } = GUARDS;
      // #221: the shield's guard; every other weapon has one of its own.
      guardArt = 'parry';
      for (const family of ['longsword']) {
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
        const good = after !== null && fo.broken > 1.4 && fo.windup <= 0 && after.cd < parry.cooldown && Math.abs(spent - parry.cost * (1 - parry.focusBack)) < 1.5 && linked === 0;
        if (good) ok(`${family} parry (key ${key}): the Striker breaks and staggers ${fo.stagger.toFixed(2)} s; ${spent.toFixed(1)} Focus spent net of the half given back, ${after!.cd.toFixed(2)} s of ${parry.cooldown} s cooldown left, ${linked} shader links`);
        else fail(`${family} parry: parried ${parried >= 0}, broken ${fo.broken.toFixed(2)}, stagger ${fo.stagger.toFixed(2)}, cooldown ${after?.cd}, spent ${spent.toFixed(1)}, links ${linked}`);
      }
      await sheet(rows, 'parry-sheet');

      // Raised too early and held: the blow is stopped for some Focus, nobody is stunned, and it comes down by itself.
      const P = await yard('warrior', 'longsword', false);
      const key = await keyOf('parry');
      const early = await striker(P);
      await untilWindup(early, parry.window + 0.2);
      const hp0 = (await vitals()).hp;
      await page.keyboard.down(key);
      await step(Math.round((parry.window + 0.45) * 60), false);
      const { tally } = await guards();
      const kept = (await vitals()).hp;
      const struck = await foe(early);
      await shot('../97/parry-held');
      await step(Math.round(parry.max * 60), false);
      const down = (await guards()).up;
      await page.keyboard.up(key);
      if (tally.blocked >= 1 && tally.perfect === 0 && kept >= hp0 && struck.broken <= 0 && down === null) ok(`a parry raised too early still stops the blow, stuns nobody, and comes down by itself after ${parry.max} s`);
      else fail(`held parry: ${JSON.stringify(tally)}, health ${hp0} → ${kept}, broken ${struck.broken.toFixed(2)}, up ${JSON.stringify(down)}`);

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
      await debug(page, `__a.builds.wield('longsword')`);
      const res = (): Promise<{ geometries: number; textures: number; programs: number; materials: number }> => debug(page, '__a.vfx.stats()');
      await debug(page, `(__a.training.clear(), __a.loadout.reset(), __a.loadout.set(6, 'parry'))`);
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
      guardArt = 'mirror';
      /** An archer 11 m ahead; wait until its arrow is about to arrive: only the first moment sends it back. */
      const loosed = async (): Promise<boolean> => {
        for (let i = 0; i < 900; i++) {
          const { shots } = await debug<{ shots: Array<{ team: string; x: number; z: number }> }>(page, '__a.elements.state()');
          const p = await hero();
          if (shots.some((shot) => shot.team === 'hollow' && Math.hypot(shot.x - p.x, shot.z - p.z) < 5)) return true;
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
      // Off the default bar (#215), a skill like others (#221).
      guardArt = 'tower';
      const P = await yard('warrior', 'longsword', false);
      const key = await keyOf('tower');
      const id = await striker(P);
      await sideCamera(P);
      // Held well before the blow, so it is a plain block.
      await untilWindup(id, 0.5);
      const hp0 = (await vitals()).hp;
      const links0 = await links();
      // The cases before leave their own blocks in the tally.
      const blocked0 = (await guards()).tally.blocked;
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
        if (!blowTile && (await guards()).tally.blocked > blocked0) {
          lost = f0 - now;
          await step(3);
          blowTile = await tile();
        }
        f0 = now;
      }
      const after = (await guards()).tally;
      const t = { ...after, blocked: after.blocked - blocked0 };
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

      // No shield: its key takes a skill of the sword's own (#215), and it cannot be cast.
      await yard('warrior', 'longsword', true);
      await debug(page, "__a.builds.unequip('offhand')");
      await step(20, false);
      const bar = await debug<Array<string | null>>(page, '__a.loadout.get()');
      const cast = await debug<boolean>(page, "__a.cast('tower')");
      await step(4);
      if (!bar.includes('tower') && bar[1] !== null && !cast && (await guards()).up === null && (await cooldown('tower')) === 0) ok(`without a shield Tower Guard leaves its key to ${bar[1]} and cannot be cast`);
      else fail(`no shield: bar ${bar.join()}, cast ${cast}, up ${JSON.stringify((await guards()).up)}, cooldown ${await cooldown('tower')}`);
      guardArt = null;
    }

    // ---- #104: the new defences -------------------------------------------
    if (want('wards')) {
      interface Wards {
        barriers: Array<{ id: string; cells: number; standing: number; charged: number; life: number }>;
        veil: { life: number; charge: number } | null;
        rime: number | null;
        wheel: { life: number; carry: string | null } | null;
        tally: Record<'stopped' | 'brokenCells' | 'blocked' | 'veiled' | 'turned' | 'chilled' | 'frozen' | 'shocked' | 'steam' | 'iced' | 'melted', number>;
      }
      const wards = (): Promise<Wards> => debug<Wards>(page, '__a.wards.state()');
      const counts = (): Promise<Record<string, number>> => debug(page, '__a.elements.state().reactions');
      const say = (good: boolean, yes: string, no: unknown): void => (good ? ok(yes) : fail(`${yes}: ${JSON.stringify(no)}`));
      /** Shaders linked since the ground was cleared, whatever a restart of the run links. */
      let base = 0;
      const late: string[] = [];
      const tally = async (what: string): Promise<void> => {
        const n = (await links()) - base;
        if (n > 0) late.push(`${what} ${n}`);
      };
      const call = (id: string, x: number, z: number): Promise<unknown> => debug(page, `__a.cast('${id}', { target: { x: ${x}, z: ${z} }, charge: 0.4 })`);
      /** Fresh ground with free casts; the hero can be hurt. */
      const ground = async (family: string): Promise<V> => {
        const P = await yard(MELEE.has(family) ? 'warrior' : 'mage', family, false);
        await debug(page, "(__a.training.toggle('noCooldowns', true), __a.training.toggle('infiniteFocus', true), __a.elements.clear(), __a.vfx.clear())");
        // One of each kind far off: a Hollow's own material links with the first of its kind, not with what is checked here.
        await debug(page, `(['husk', 'archer', 'golem'].forEach((k, i) => __a.spawnEnemy(k, ${P.x + 40} + i * 4, ${P.z + 40})), __a.training.spawn('striker', ${P.x + 36}, ${P.z + 40}))`);
        await step(30);
        await debug(page, `__a.camera({ x: ${P.x + 30}, y: ${P.y + 6}, z: ${P.z + 30} }, { x: ${P.x + 44}, y: ${P.y}, z: ${P.z + 40} })`);
        await step(4);
        await debug(page, '__a.clearCamera()');
        await step(4);
        base = await links();
        return P;
      };
      const archerAt = (P: V): Promise<number> => debug<number>(page, `__a.spawnEnemy('archer', ${P.x}, ${P.z - 10})`);
      const until = async (test: () => Promise<boolean>, frames: number): Promise<boolean> => {
        for (let i = 0; i < frames; i += 2) {
          if (await test()) return true;
          await step(2, false);
        }
        return false;
      };
      const at = (id: number): Promise<{ x: number; z: number } | undefined> => debug(page, `__a.hollow.list().find((e) => e.id === ${id})`);

      // The real key and click: aimed like any placed art, paid for, cooling.
      let P = await yard('mage', 'staff', false);
      await debug(page, "__a.loadout.set(0, 'lattice')");
      const spot = await project(P.x, P.y, P.z - 3.6);
      await page.mouse.move(spot!.clientX, spot!.clientY);
      const focus0 = (await vitals()).focus;
      await page.keyboard.press('q');
      await step(4);
      const armed = await debug<{ aiming: unknown }>(page, '__a.aim.state()');
      await page.mouse.down();
      await page.mouse.up();
      await step(30);
      let w = await wards();
      say(Boolean(armed.aiming) && w.barriers[0]?.id === 'lattice' && focus0 - (await vitals()).focus > 18 && (await cooldown('lattice')) > 10, `Halo Lattice: Q shows where it will stand, a click raises ${w.barriers[0]?.cells} cells for its Focus and cooldown`, { armed, w });

      // An archer's shot stops in it; the hero's own goes through.
      P = await ground('staff');
      await call('lattice', P.x, P.z - 3.6);
      await step(30, false);
      await archerAt(P);
      const hp0 = (await vitals()).hp;
      await until(async () => (await wards()).tally.stopped > 0, 400);
      await shot('../97/ward-lattice');
      w = await wards();
      say(w.tally.stopped > 0 && (await vitals()).hp >= hp0, `an archer's shot stops in the Lattice (${w.tally.stopped}), the hero unhurt`, w);
      const target = (await debug<number[]>(page, `(__a.hollow.list().forEach((e) => __a.hollow.hit(e.id, 1e9, 1)), __a.training.spawn('sentinel', ${P.x}, ${P.z - 8}))`))[0];
      await debug(page, `__a.verbs.lock(${target})`);
      const hits0 = await debug<number>(page, '__a.training.stats().hits');
      await debug(page, "__a.cast('bolt')");
      await step(60, false);
      say((await debug<number>(page, '__a.training.stats().hits')) > hits0, 'the hero\'s own bolt passes through it', w);

      // Cell by cell, and stone shatters.
      await tally('lattice');
      P = await ground('staff');
      await call('lattice', P.x, P.z - 3.6);
      await step(30, false);
      const one = await debug<number[]>(page, `[1, 1, 1, 1].map(() => { __a.wards.strike(${P.x}, ${P.z - 8}, 1, 'aether'); return __a.wards.state().barriers[0].standing; })`);
      const c0 = (await counts()).splinter ?? 0;
      await debug(page, `__a.wards.strike(${P.x + 2}, ${P.z - 8}, 4, 'stone')`);
      const seven = (await wards()).barriers[0];
      await step(6);
      await shot('../97/ward-splinter');
      const cells = seven.cells;
      say(one[2] === cells && one[3] === cells - 1 && one[3] - seven.standing >= 5 && ((await counts()).splinter ?? 0) > c0, `four light blows break one cell, one heavy stone blow ${one[3] - seven.standing} (reaction: splinter)`, { one, seven });
      const golem = await debug<number>(page, `__a.spawnEnemy('golem', ${P.x - 1}, ${P.z - 7})`);
      const before = (await wards()).barriers[0]?.standing ?? 0;
      await until(async () => ((await wards()).barriers[0]?.standing ?? 0) < before - 3, 500);
      say(((await wards()).barriers[0]?.standing ?? 0) < before - 3, 'a golem walks into it and breaks its way through', { golem, before, now: await wards() });

      // Storm stays in it.
      await tally('stone');
      P = await ground('staff');
      await call('lattice', P.x, P.z - 3.6);
      await step(30, false);
      await call('thunder', P.x, P.z - 4);
      await step(40, false);
      const charged = (await wards()).barriers[0]?.charged ?? 0;
      const husk = await debug<number>(page, `__a.spawnEnemy('husk', ${P.x}, ${P.z - 6})`);
      await until(async () => (await wards()).tally.shocked > 0, 200);
      w = await wards();
      say(charged > 0 && w.tally.shocked > 0 && ((await counts()).electrify ?? 0) > 0, `Thunderclap stays in the Lattice (${charged.toFixed(1)} s) and shocks a husk that touches it`, { charged, husk, w });

      // Cloister: every side, holes, bodies held, time.
      await tally('storm');
      P = await ground('staff');
      await call('cloister', P.x, P.z - 4);
      await step(40);
      const h1 = (await vitals()).hp;
      for (const [x, z] of [[0, -4], [4, 0], [-4, 1], [0, 5]]) await debug(page, `__a.blades.strikeHero(5, ${P.x + x}, ${P.z + z})`);
      const held = (await vitals()).hp;
      const near = await debug<number>(page, `__a.spawnEnemy('husk', ${P.x}, ${P.z - 4})`);
      await step(80, false);
      const pos = await at(near);
      await shot('../97/ward-cloister');
      const gap = pos ? Math.hypot(pos.x - P.x, pos.z - P.z) : 0;
      for (let i = 0; i < 3; i++) await debug(page, `__a.blades.strikeHero(5, ${P.x + 4}, ${P.z})`);
      const holed = (await vitals()).hp;
      await step(380, false);
      say(held >= h1 && gap > 1.6 && holed < held && (await wards()).barriers.length === 0, `Cloister stops blows from four sides and holds a husk ${gap.toFixed(2)} m off; through a hole the blow lands; it goes out by itself`, { h1, held, holed, gap, w: await wards() });

      // Rainveil: slow, weak shots; soaked waders; steam, ice, storm.
      const veil = async (): Promise<V> => {
        const Q = await ground('staff');
        await call('veil', Q.x, Q.z - 3.8);
        await step(40);
        return Q;
      };
      await tally('cloister');
      P = await veil();
      await archerAt(P);
      await until(async () => (await wards()).tally.veiled > 0, 400);
      await step(2);
      await shot('../97/ward-veil');
      const slow = await debug<number>(page, '__a.hollow.fx().arrows');
      say((await wards()).tally.veiled > 0 && slow > 0, 'an archer\'s shot comes out of the Rainveil slowed and still in the air', await wards());
      await tally('veil shot');
      P = await veil();
      const wader = await debug<number>(page, `__a.spawnEnemy('husk', ${P.x}, ${P.z - 5.2})`);
      let soaked = false;
      let inWater = 0;
      for (let i = 0; i < 100; i++) {
        await step(2, false);
        soaked ||= await debug<boolean>(page, `(__a.elements.state().enemies.find((e) => e.id === ${wader})?.statuses.soaked ?? 0) > 0`);
        const p = await at(wader);
        if (p && Math.abs(p.z - (P.z - 3.8)) < 0.9) inWater += 2;
      }
      say(soaked && inWater > 40, `a husk wades through it for ${(inWater / 60).toFixed(1)} s and comes out soaked`, { soaked, inWater });
      await tally('veil wade');
      P = await veil();
      await call('starfall', P.x, P.z - 4.5);
      await until(async () => (await wards()).tally.steam > 0, 200);
      w = await wards();
      say(w.tally.steam > 0 && w.veil === null, 'fire boils the veil into steam', w);
      await tally('veil steam');
      P = await veil();
      await call('nova', P.x, P.z - 4);
      await until(async () => (await wards()).tally.iced > 0, 120);
      await step(30);
      await shot('../97/ward-ice');
      w = await wards();
      const ice = await debug<number>(page, '__a.elements.state().covers');
      say(w.tally.iced > 0 && w.veil === null && ice > 0, 'frost turns the veil into raised ice', { w, ice });
      await tally('veil ice');
      P = await veil();
      await call('thunder', P.x, P.z - 4);
      await step(30, false);
      await debug(page, `__a.spawnEnemy('husk', ${P.x}, ${P.z - 5})`);
      await until(async () => (await wards()).tally.shocked > 0, 160);
      say((await wards()).tally.shocked > 0, 'lightning runs through the veil and shocks who touches it', await wards());

      // Rimeguard, by its key.
      await tally('veil storm');
      P = await ground('katana');
      await debug(page, "__a.loadout.set(0, 'rime')");
      let id = await striker(P);
      await untilWindup(id, 0.14);
      await step(1);
      base = await links(); // its telegraph's own
      const h2 = (await vitals()).hp;
      await page.keyboard.press('q');
      await step(14);
      await shot('../97/ward-rime');
      w = await wards();
      const frozen = w.tally.frozen;
      say(frozen === 1 && (await vitals()).hp >= h2, 'Rimeguard met as it goes up takes the whole blow and freezes the Striker', w);
      await tally('rime freeze');
      P = await ground('katana');
      await debug(page, "__a.loadout.set(0, 'rime')");
      id = await striker(P);
      await untilWindup(id, 0.7);
      await step(1);
      base = await links(); // its telegraph's own
      const t2 = (await wards()).tally.chilled;
      await page.keyboard.press('q');
      await step(60, false);
      say((await wards()).tally.chilled === t2 + 1, 'later in its time it chills instead', await wards());
      await step(120, false);
      await page.keyboard.press('q');
      await step(20, false);
      const up = (await wards()).rime !== null;
      await debug(page, `__a.elements.paint('solar', ${P.x}, ${P.z}, 1.5)`);
      await step(4, false);
      const now = await hero();
      await debug(page, `__a.elements.paint('solar', ${now.x}, ${now.z}, 1.5)`);
      await step(4, false);
      say(up && (await wards()).rime === null && (await wards()).tally.melted > 0, 'fire under it melts it', await wards());

      // Galewheel.
      await tally('rime chill');
      P = await ground('katana');
      await archerAt(P);
      const h3 = (await vitals()).hp;
      const flew = await until(async () => (await debug<{ arrows: number }>(page, '__a.hollow.fx()')).arrows > 0, 500);
      await call('galewheel', P.x, P.z - 4);
      await until(async () => (await wards()).tally.turned > 0, 60);
      await step(3);
      await shot('../97/ward-wheel');
      await step(30, false);
      say(flew && (await wards()).tally.turned > 0 && (await vitals()).hp >= h3, 'Galewheel turns an archer\'s shot away', await wards());
      await tally('wheel');
      P = await ground('katana');
      await debug(page, `__a.elements.paint('solar', ${P.x}, ${P.z}, 2.2)`);
      await call('galewheel', P.x, P.z - 4);
      await step(40);
      const carry = (await wards()).wheel?.carry;
      const left = await debug<{ burning: number }>(page, `__a.elements.surfaces(${P.x + 1}, ${P.z}).here`);
      say(carry === 'solar' && !(left.burning > 0) && ((await counts()).gather ?? 0) > 0, 'over fire it sweeps the ground clean and burns', { carry, left });

      // Nothing compiled on the way, and raising them for a while leaves the GPU flat.
      const res = (): Promise<Record<string, number>> => debug(page, '__a.vfx.stats()');
      await tally('wheel fire');
      P = await ground('staff');
      const loop = async (n: number): Promise<void> => {
        for (let i = 0; i < n; i++) {
          for (const art of ['lattice', 'cloister', 'veil', 'galewheel']) {
            await call(art, P.x, P.z - 4);
            await step(26, false);
          }
          await debug(page, `__a.wards.strike(${P.x}, ${P.z - 8}, 6, 'stone')`);
        }
        await step(400, false);
        await step(4);
      };
      await loop(2);
      const r0 = await res();
      await loop(10);
      const r1 = await res();
      await tally('loop');
      say(late.length === 0 && ['geometries', 'textures', 'programs', 'materials'].every((k) => r1[k] <= r0[k]), `no shader linked by any of it; 40 defences leave geometries, textures, programs and materials flat`, { late, r0, r1 });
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
      await page.keyboard.press('KeyO');
      await step(70);
      const up = await hero();
      await debug(page, `__a.verbs.lock(${id})`);
      const before = (await verbs()).dives;
      await debug(page, '__a.verbs.press()');
      await step(50);
      const down = await hero();
      const dives = (await verbs()).dives - before;
      const dist = Math.hypot(down.x - P.x, down.z - (P.z - 12));
      if (dives === 1 && dist < 3 && down.y < up.y - 1) ok(`attacking in flight dives onto the target (from ${(up.y - P.y).toFixed(1)} m up to ${dist.toFixed(1)} m from it)`);
      else fail(`dive: dives ${dives}, distance ${dist.toFixed(1)}, y ${up.y.toFixed(1)} → ${down.y.toFixed(1)}`);
      // #163: with flight off in fights, the glide is where a dive comes from.
      await debug(page, `__a.teleport(${P.x}, ${P.z})`);
      await step(90);
      await page.keyboard.press('KeyO');
      await page.keyboard.down('Space');
      await step(110);
      await debug(page, '__a.verbs.drop()');
      await step(25);
      const glides = await debug<boolean>(page, '__a.state().locomotion.gliding');
      const wind = (await verbs()).dives;
      await debug(page, '__a.verbs.press()');
      await step(50);
      await page.keyboard.up('Space');
      const at = await hero();
      const off = Math.hypot(at.x - P.x, at.z - (P.z - 12));
      if (glides && (await verbs()).dives === wind + 1 && off < 3) ok(`attacking from a glide dives too (to ${off.toFixed(1)} m from the target)`);
      else fail(`glide dive: gliding ${glides}, dives ${(await verbs()).dives - wind}, distance ${off.toFixed(1)}`);
    }

    /* ---- 8. Bindings in Settings -------------------------------------- */
    /* ---- #107: water forms are ordinary skills on ordinary keys; the breath is a buff for them ---- */
    if (want('tidal')) {
      await enter('warrior', { cooldowns: false, frozen: true });
      await arm('katana');
      await page.mouse.move(640, 300);
      const lastCast = (): Promise<string | null> => debug<string | null>(page, '__a.aim.state().lastCast?.id ?? null');
      const forms = ['tide1', 'tide3', 'tide5', 'tide7', 'tide11'];
      await debug(page, `(${JSON.stringify(forms)}.forEach((art, slot) => __a.loadout.set(slot, art)), __a.loadout.set(9, 'breath'))`);
      await page.keyboard.press(KEY.buff3);
      await step(20);
      const breathing = await debug<number>(page, '__a.state().tidal');
      const wrong: string[] = [];
      for (const [i, code] of ['KeyQ', 'KeyE', 'KeyR', KEY.skill4, KEY.skill5].entries()) {
        await page.keyboard.press(code);
        await step(2);
        if (await debug<boolean>(page, 'Boolean(__a.aim.state().aiming)')) {
          await page.mouse.down();
          await page.mouse.up();
        }
        await step(90, false);
        const id = await lastCast();
        if (id !== forms[i]) wrong.push(`${code} → ${id}, not ${forms[i]}`);
      }
      if (breathing > 0 && wrong.length === 0) ok(`water forms cast from the five skill keys, under the breath (${breathing.toFixed(1)} s left)`);
      else fail(`water forms: breath ${breathing.toFixed(1)}, ${wrong.join('; ')}`);
    }

    if (want('bindings')) {
      await debug(page, `(__a.resume(), __a.settings.open('controls'))`);
      await page.waitForTimeout(400);
      const text = await page.evaluate(() => document.querySelector('.settings-sheet, #settings, [class*="settings"]')?.textContent ?? document.body.textContent ?? '');
      const rows = ['Lock on', 'Evade'].filter((label) => text.includes(label));
      const gone = (await page.locator('[data-bind="parry"]').count()) === 0;
      const lockKey = (await page.locator('[data-bind="lockOn"]').textContent())?.trim();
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
      if (rows.length === 2 && gone && now === was && lockKey === '—') ok(`Settings → Controls lists ${rows.join(', ')} (lock on has no key) and no Parry; the right button cannot be bound (dodge stays ${was})`);
      else fail(`settings: lock key ${lockKey}, rows ${rows.join(',')}, parry row gone ${gone}, dodge ${was} → ${now}`);
      await debug(page, '__a.settings.close()');

      // A parry key the player had chosen: dropped, explained once.
      await page.evaluate(() => localStorage.setItem('aurelith.settings.v1', JSON.stringify({ version: 5, autoDetected: true, controls: { bindings: { parry: 'KeyJ' } } })));
      const explained = async (): Promise<boolean> => {
        await openGame(page, url, 'play=1&training=1&seed=11&debug=1&mute=1');
        await waitForPlaying(page, { timeout: 180_000 });
        await debug(page, '__a.builds.plain(true)');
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
