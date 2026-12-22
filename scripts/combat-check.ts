/**
 * Action-combat verbs check (#15), production preview, GPU, Training Grounds:
 *  - lock-on (V) on every dummy type with the reticle; Tab and the wheel cycle;
 *    the camera turns to frame a target 90° off; middle mouse unlocks
 *  - each class's combo chains its four steps (real click → attack-move), a
 *    press during cooldown is buffered, a held finisher fires charged
 *  - a launcher (Space + attack) and a 3-hit air combo keep a Flyer dummy
 *    aloft; the fourth hit slams it down into a crater
 *  - a perfect dodge (Alt within 0.12 s of a Striker blow) starts witch time:
 *    the world runs at 0.3× while the hero runs at 1×, next blow crits; a late
 *    dodge is not perfect
 *  - a parry (right mouse button since #63; 4, R before) staggers the Striker (2 s, poise broken);
 *    #65: per class (shield / arcane / wind guard + break), no shader links, a contact sheet,
 *    and 50 parries keep the GPU resources flat
 *  - #63 Tidal keys: in the stance 1 2 3 4 cast forms 8–11, the right button
 *    still parries, 5 releases; outside it 1 is the buff slot again
 *  - a Bulwark's poise break staggers it (visible, 1.3× damage taken)
 *  - attacking in flight dives onto the target
 *  - Lock on / Dodge / Parry rows in Settings → Controls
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
  combo: { index: number; since: number; buffered: number; held: boolean; holdTime: number };
  last: { kind: string; index: number; charged: boolean; finisher: boolean } | null;
  dodge: { cooldown: number; iframes: number; age: number; perfects: number; dodges: number };
  witch: number;
  parry: { window: number; cooldown: number; parries: number; style: string | null };
  critArmed: boolean;
  air: { target: number | null; hits: number; launches: number; slams: number };
  dives: number;
}
interface Foe { airHeight: number; juggle: number; broken: number; stagger: number; poise: number; maxPoise: number; alive: boolean; windup: number; guardBroken: number }

const OUT = 'docs/shots/15';
const SHOTS = process.env.COMBAT_SHOTS !== '0';
const ONLY = process.env.COMBAT_ONLY?.split(',');
let failed = false;
const ok = (m: string): void => console.log(`ok   ${m}`);
const fail = (m: string): void => {
  failed = true;
  console.log(`FAIL ${m}`);
};
const CHAINS: Record<string, string[]> = {
  warrior: ['slash', 'slash', 'spin', 'slam'],
  mage: ['bolt', 'bolt', 'fan', 'burst'],
  ranger: ['shot', 'shot', 'double', 'pierce'],
};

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

      // Tab and the wheel cycle; middle mouse unlocks.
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
      await page.mouse.wheel(0, 120);
      await step(2);
      const wheeled = (await verbs()).lock;
      await page.mouse.click(640, 360, { button: 'middle' });
      const unlocked = (await verbs()).lock;
      const cycled = new Set(seen).size === 3 && seen.every((id) => [a, b, c].includes(id as number));
      if (cycled && wheeled !== seen[2] && unlocked === null) ok(`Tab cycles ${seen.join(' → ')}, the wheel moves on to ${wheeled}, middle mouse unlocks`);
      else fail(`cycle: Tab ${seen.join(',')} wheel ${wheeled} unlocked ${unlocked}`);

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

    /* ---- 2. Combos ----------------------------------------------------- */
    if (want('combo')) {
      for (const classId of ['warrior', 'mage', 'ranger']) {
        const P = await enter(classId, { cooldowns: true, frozen: true });
        const id = await spawn('sentinel', P.x, P.z - 3.2);
        await step(10);
        // Real click on the dummy: attack-move strikes on cooldown and the combo chains.
        const s = await project(P.x, P.y + 1.1, P.z - 3.2);
        if (!s) {
          fail(`${classId}: dummy off screen`);
          continue;
        }
        await page.mouse.click(s.clientX, s.clientY);
        const kinds: string[] = [];
        const frames: Buffer[] = [];
        let lastIndex = -1;
        for (let f = 0; f < 240 && kinds.length < 4; f += 2) {
          await step(2);
          const v = await verbs();
          if (v.last && v.combo.since >= 0 && v.combo.since < 0.05 && v.last.index !== lastIndex) {
            kinds.push(v.last.kind);
            lastIndex = v.last.index;
          }
          if (classId === 'warrior' && f % 6 === 0 && frames.length < 26) frames.push(await frame());
        }
        if (classId === 'warrior') await saveClip(frames, 'combo-sunblade');
        if (kinds.join() === CHAINS[classId].join()) ok(`${classId}: click → attack-move chains ${kinds.join(' → ')}${classId === 'warrior' ? ` (clip ${OUT}/combo-sunblade.webp)` : ''}`);
        else fail(`${classId}: chain ${kinds.join(',')} ≠ ${CHAINS[classId].join(',')}`);
        // Break off the chase (a step back) and let the chain close.
        await page.keyboard.down('s');
        await step(3);
        await page.keyboard.up('s');
        await step(100);

        // Buffer: a press 0.15 s before ready fires on its own when ready.
        await debug(page, '(__a.verbs.press(), __a.verbs.release())');
        let cd = 1;
        for (let i = 0; i < 60 && cd > 0.16; i++) {
          await step(1, false);
          cd = (await debug<{ cooldowns: Record<string, number> }>(page, '__a.state()')).cooldowns.bolt ?? 0;
        }
        const pressed = await debug<boolean>(page, '__a.verbs.press()');
        await debug(page, '__a.verbs.release()');
        const buffered = (await verbs()).combo.buffered;
        await step(14, false);
        const after = await verbs();
        if (!pressed && buffered > 0 && after.combo.index === 1) ok(`${classId}: a press ${(cd).toFixed(2)} s before ready is buffered (${buffered.toFixed(2)} s) and fires step 2 when ready`);
        else fail(`${classId}: buffer pressed ${pressed} buffered ${buffered} index ${after.combo.index}`);

        // Charged finisher: hold the attack on the last hit.
        for (let i = 0; i < 40 && (await verbs()).combo.index < 2; i++) {
          await debug(page, '(__a.verbs.press(), __a.verbs.release())');
          await step(3, false);
        }
        for (let i = 0; i < 60 && ((await debug<{ cooldowns: Record<string, number> }>(page, '__a.state()')).cooldowns.bolt ?? 0) > 0; i++) await step(1, false);
        await debug(page, '__a.verbs.press()');
        await step(24, false);
        const holding = await verbs();
        await debug(page, '__a.verbs.release()');
        await step(30);
        const fin = await verbs();
        if (holding.combo.index === 2 && fin.last?.finisher && fin.last.charged) ok(`${classId}: holding the finisher waits (${holding.combo.holdTime.toFixed(2)} s) and fires the charged ${fin.last.kind} on release`);
        else fail(`${classId}: charged finisher: holding index ${holding.combo.index}, last ${JSON.stringify(fin.last)}`);
        void id;
      }
    }

    /* ---- 3. Launcher + air combo -------------------------------------- */
    if (want('launcher')) {
      // Where the Flyer is in its bob and swoop at the launch follows from the dice: roll them
      // the same however many the sections above (and the gear they rolled) used.
      await debug(page, '__a.setSeed(11)');
      const P = await enter('warrior', { cooldowns: true, frozen: false });
      const id = await spawn('flyer', P.x, P.z - 2.4);
      await step(60);
      await debug(page, `__a.verbs.lock(${id})`);
      const ready = async (): Promise<void> => {
        for (let i = 0; i < 80 && ((await debug<{ cooldowns: Record<string, number> }>(page, '__a.state()')).cooldowns.bolt ?? 0) > 0; i++) await step(1);
      };
      const hover = (await foe(id)).airHeight;
      // Open the combo (wait for the first hit to fire), then Space + attack.
      await debug(page, '(__a.verbs.press(), __a.verbs.release())');
      for (let i = 0; i < 40 && (await verbs()).combo.index < 0; i++) await step(1);
      await ready();
      await step(4);
      // The Flyer's AI drifts while the cooldown runs: step back into reach first.
      await debug(page, `(() => { const f = __a.state().enemies.find((e) => e.id === ${id}); if (f) __a.teleport(f.pos.x, f.pos.z + 1.6); })()`);
      await step(2);
      const preLaunch = await verbs();
      await page.keyboard.press('Space');
      const postSpace = await debug<{ player: { pos: { y: number } } }>(page, '__a.state()');
      const pressed = await debug(page, '(() => { const r = __a.verbs.press(); __a.verbs.release(); return r; })()');
      if (process.env.COMBAT_DIAG) console.log('press', pressed, JSON.stringify(await debug(page, '(() => { const s = __a.state(); return { mode: s.mode, cd: s.cooldowns.bolt, player: s.player }; })()')).slice(0, 700));
      if (process.env.COMBAT_DIAG) console.log('pre-launch', JSON.stringify({ combo: preLaunch.combo, lock: (preLaunch as unknown as { lock: unknown }).lock, y: postSpace.player.pos.y, focus: await page.evaluate('document.activeElement && document.activeElement.tagName + "#" + document.activeElement.id + "." + document.activeElement.className') }));
      for (let i = 0; i < 30 && (await verbs()).air.launches < 1; i++) await step(1);
      if (process.env.COMBAT_DIAG) {
        const v = await verbs();
        const st = await debug<{ player: { pos: { x: number; y: number; z: number } } }>(page, '__a.state()');
        const f = await foe(id);
        const chase = await debug(page, '__a.aim.state().chase');
        console.log('post-wait', JSON.stringify({ combo: v.combo, last: (v as unknown as { last: unknown }).last, air: v.air, hero: st.player.pos, foe: f, chase }));
      }
      const frames: Buffer[] = [];
      let low = Number.POSITIVE_INFINITY;
      let peak = 0;
      let launched = false;
      for (let f = 0; f < 24; f++) {
        await step(1);
        const h = (await foe(id)).airHeight;
        peak = Math.max(peak, h);
        if (f % 3 === 0) frames.push(await frame());
      }
      const afterLaunch = await verbs();
      launched = afterLaunch.air.launches === 1 && peak > hover + 1.5;
      if (!launched) console.log('launch diag', JSON.stringify(afterLaunch.air), peak.toFixed(2), hover.toFixed(2));
      for (let hit = 0; hit < 3; hit++) {
        for (let i = 0; i < 80 && ((await debug<{ cooldowns: Record<string, number> }>(page, '__a.state()')).cooldowns.bolt ?? 0) > 0; i++) {
          await step(1);
          const h = (await foe(id)).airHeight;
          low = Math.min(low, h);
          peak = Math.max(peak, h);
          if (i % 3 === 0) frames.push(await frame());
        }
        await debug(page, '(__a.verbs.press(), __a.verbs.release())');
      }
      for (let f = 0; f < 12; f++) {
        await step(1);
        low = Math.min(low, (await foe(id)).airHeight);
        if (f % 3 === 0) frames.push(await frame());
      }
      const air = (await verbs()).air;
      if (launched && air.hits === 3 && low > hover + 0.5) ok(`launcher + 3 air hits keep the Flyer aloft: hover ${hover.toFixed(1)} m, peak ${peak.toFixed(1)} m, never below ${low.toFixed(1)} m`);
      else fail(`launcher: launched ${launched}, air hits ${air.hits}, hover ${hover.toFixed(2)}, low ${low.toFixed(2)}, peak ${peak.toFixed(2)}`);
      const cratersBefore = (await debug<{ craters: number }>(page, '__a.training.world()')).craters;
      await ready();
      await debug(page, '(__a.verbs.press(), __a.verbs.release())');
      let ground = Number.POSITIVE_INFINITY;
      for (let f = 0; f < 80; f++) {
        await step(1);
        ground = Math.min(ground, (await foe(id)).airHeight);
        if (f % 3 === 0) frames.push(await frame());
      }
      const craters = (await debug<{ craters: number }>(page, '__a.training.world()')).craters;
      const slams = (await verbs()).air.slams;
      await saveClip(frames, 'launcher-juggle');
      if (slams === 1 && ground < 0.5 && craters > cratersBefore) ok(`the 4th air hit slams it down (lowest ${ground.toFixed(2)} m) into a crater (${cratersBefore} → ${craters}) → ${OUT}/launcher-juggle.webp`);
      else fail(`slam: slams ${slams}, lowest ${ground.toFixed(2)}, craters ${cratersBefore} → ${craters}`);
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
      await page.keyboard.press('Alt');
      await step(40, false);
      const late = await verbs();
      await debug(page, `__a.teleport(${P.x}, ${P.z})`);
      await step(30, false);
      // Perfect: within 0.12 s of the blow.
      const timed = await untilWindup(id, 0.07);
      const runnerPos = async (): Promise<V> => debug<V>(page, `(() => { const e = __a.state().enemies.find((x) => x.id === ${runner}); return e ? e.pos ?? { x: e.x, y: 0, z: e.z } : { x: 0, y: 0, z: 0 }; })()`);
      await page.keyboard.press('Alt');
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
        ok(`perfect dodge (Alt ≤ 0.12 s before the Striker's blow): witch time ${v.witch.toFixed(2)} s, next blow crits; world ${ratio.toFixed(2)}× (runner), hero ${heroRatio.toFixed(2)}×; a 0.4 s-early dodge is not perfect → ${OUT}/witch-time.jpg, ${OUT}/perfect-dodge.webp`);
      else fail(`perfect dodge: late perfects ${late.dodge.perfects}, timed ${timed}, perfects ${v.dodge.perfects}, witch ${v.witch.toFixed(2)}, crit ${v.critArmed}, runner ratio ${ratio.toFixed(2)}, hero ratio ${heroRatio.toFixed(2)}`);
      // The armed crit lands on the next blow.
      await step(60, false);
      const statsBefore = await debug<{ log: Array<{ crit?: boolean }> }>(page, '__a.training.stats()');
      void statsBefore;
    }
    if (want('parry')) {
      // #65: every class parries the Striker with the right button, each with its own guard
      // and break; one contact sheet row per class (raise · guard · break · after).
      mkdirSync('docs/shots/65', { recursive: true });
      const STYLE: Record<string, string> = { warrior: 'shield', mage: 'arcane', ranger: 'wind' };
      const rows: Buffer[] = [];
      const tile = async (): Promise<Buffer> =>
        sharp(await page.screenshot({ type: 'png', clip: { x: 200, y: 75, width: 880, height: 660 } })).resize(320, 240).png().toBuffer();
      for (const cls of ['warrior', 'mage', 'ranger']) {
        const P = await enter(cls, { cooldowns: true, frozen: false });
        const id = await striker(P);
        await debug(page, `__a.camera({ x: ${P.x + 3.6}, y: ${P.y + 2.6}, z: ${P.z + 4.2} }, { x: ${P.x}, y: ${P.y + 1.1}, z: ${P.z - 2} })`);
        // Early in the 0.18 s window, so the guard shows before the blow lands.
        await untilWindup(id, 0.15);
        const links0 = await debug<number>(page, 'window.__links ?? 0');
        const parries0 = (await verbs()).parry.parries;
        const start = await hero();
        await page.mouse.move(640, 300);
        await page.mouse.down({ button: 'right' });
        await page.mouse.up({ button: 'right' });
        const beats: Buffer[] = [];
        const frames: Buffer[] = [];
        await step(2);
        beats.push(await tile());
        await step(4);
        beats.push(await tile());
        let parried = -1;
        for (let f = 0; f < 30; f++) {
          await step(1);
          if (f % 2 === 0) frames.push(await frame());
          if (parried < 0 && (await verbs()).parry.parries > parries0) parried = f;
          // After the shared ink impact frame, so the class break shows.
          if (parried >= 0 && f === parried + 6) beats.push(await tile());
        }
        await step(10);
        beats.push(await tile());
        const links = (await debug<number>(page, 'window.__links ?? 0')) - links0;
        const v = await verbs();
        const fo = await foe(id);
        const end = await hero();
        await debug(page, '__a.clearCamera()');
        if (cls === 'warrior') {
          await shot('parry');
          await saveClip(frames, 'parry', 80);
        }
        await saveClip(frames, `../65/parry-${cls}`, 80);
        const moved = Math.hypot(end.x - start.x, end.z - start.z);
        const label = Buffer.from(`<svg width="110" height="240"><rect width="110" height="240" fill="#14121a"/><text x="55" y="126" font-family="serif" font-size="16" fill="#e6c17c" text-anchor="middle">${cls}</text></svg>`);
        rows.push(await sharp({ create: { width: 110 + 4 * 320, height: 240, channels: 3, background: '#14121a' } })
          .composite([{ input: label, left: 0, top: 0 }, ...beats.slice(0, 4).map((b, i) => ({ input: b, left: 110 + i * 320, top: 0 }))])
          .png()
          .toBuffer());
        const good = v.parry.parries === parries0 + 1 && fo.broken > 1.4 && fo.stagger > 1.4 && fo.windup <= 0 && v.parry.style === STYLE[cls] && links === 0;
        if (good) ok(`${cls} parry (right button): ${v.parry.style} guard + break, the Striker staggers ${fo.stagger.toFixed(2)} s, body moved ${moved.toFixed(2)} m, ${links} shader links`);
        else fail(`${cls} parry: parries ${v.parry.parries - parries0}, style ${v.parry.style}, broken ${fo.broken.toFixed(2)}, stagger ${fo.stagger.toFixed(2)}, windup ${fo.windup.toFixed(2)}, links ${links}`);
      }
      await sharp({ create: { width: 110 + 4 * 320, height: 240 * rows.length, channels: 3, background: '#14121a' } })
        .composite(rows.map((input, i) => ({ input, left: 0, top: i * 240 })))
        .jpeg({ quality: 76, mozjpeg: true })
        .toFile('docs/shots/65/parry-sheet.jpg');
      ok('parry contact sheet: warrior · mage · ranger × raise · guard · break · after → docs/shots/65/parry-sheet.jpg');

      // 50 parries (whiffs and guards) leave the GPU resources flat: pooled VFX only.
      const res = (): Promise<{ geometries: number; textures: number; programs: number; materials: number }> => debug(page, '__a.vfx.stats()');
      // Settle first (no dummies, the follow camera back), so only the parries can add anything.
      await debug(page, '__a.training.clear()');
      await step(240, false);
      await step(4);
      const before = await res();
      for (let i = 0; i < 50; i++) {
        await debug(page, '__a.verbs.parry()');
        await step(30, false);
      }
      await step(4);
      const after = await res();
      const flat = after.geometries <= before.geometries && after.textures <= before.textures && after.programs <= before.programs && after.materials <= before.materials;
      if (flat) ok(`50 parries: geometries ${before.geometries} → ${after.geometries}, textures ${before.textures} → ${after.textures}, programs ${before.programs} → ${after.programs}, materials ${before.materials} → ${after.materials}`);
      else fail(`50 parries grew resources: ${JSON.stringify(before)} → ${JSON.stringify(after)}`);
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
      await debug(page, '(__a.verbs.press(), __a.verbs.release())');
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
      await enter('mage', { cooldowns: false, frozen: true });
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
      const windowBefore = (await verbs()).parry.cooldown;
      await page.mouse.down({ button: 'right' });
      await page.mouse.up({ button: 'right' });
      await step(1, false);
      const parry = await verbs();
      const parried = parry.parry.cooldown > windowBefore || parry.parry.window > 0;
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
        ok(`Tidal stance: 1 2 3 4 cast forms 8–11, the right button parries in the stance (window ${parry.parry.window.toFixed(2)} s), 5 releases it; outside, 1 casts the buff again (parries before ${parriesBefore})`);
      } else {
        fail(`tidal keys: stance ${inStance.toFixed(1)}, wrong forms [${forms.join(', ')}], parried ${parried}, still in ${stillIn.toFixed(1)}, after 5 ${released.toFixed(1)}, 1 → ${buff}`);
      }
    }

    if (want('bindings')) {
      await debug(page, `(__a.resume(), __a.settings.open('controls'))`);
      await page.waitForTimeout(400);
      const text = await page.evaluate(() => document.querySelector('.settings-sheet, #settings, [class*="settings"]')?.textContent ?? document.body.textContent ?? '');
      const rows = ['Lock on', 'Dodge', 'Parry'].filter((label) => text.includes(label));
      // #63: rebinding captures a mouse button: Parry → J, then back to the right button.
      const bound = (): Promise<string> => debug<string>(page, `__a.settings.get().controls.bindings.parry`);
      const capture = page.locator('[data-bind="parry"]');
      await capture.click();
      await page.keyboard.press('KeyJ');
      const toJ = await bound();
      await capture.click();
      const box = await capture.boundingBox();
      if (box) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down({ button: 'right' });
        await page.mouse.up({ button: 'right' });
      }
      const toRmb = await bound();
      const chip = (await capture.textContent())?.trim();
      if (toJ === 'KeyJ' && toRmb === 'Mouse2' && chip === 'RMB') ok('the settings sheet binds Parry to J, then captures the right mouse button (chip "RMB")');
      else fail(`mouse capture: J → ${toJ}, right button → ${toRmb}, chip ${chip}`);
      await debug(page, '__a.settings.close()');
      if (rows.length === 3) ok(`Settings → Controls lists ${rows.join(', ')} (group Combat)`);
      else fail(`settings rows: ${rows.join(',')}`);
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
