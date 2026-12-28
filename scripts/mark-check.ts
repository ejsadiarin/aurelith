/**
 * #178: a mark, not a lock. Production preview, Training Grounds, real mouse and keys, fixed steps:
 *  - aim: with an enemy marked to the left and the cursor ahead, every aimed skill of every weapon goes to the cursor
 *  - lock (#219): middle click turns the camera to them and keeps it there, never in a snap; a resting skill says so
 *  - shields (#220, #221): Thunderstep comes back on a Cloister, not on a timed mirror; the mirror holds; the Barrage's length
 *  - camera: with the setting off a marked enemy anywhere round the hero does not turn it; 4 turns it once and lets go
 *  - passed: with the marked enemy behind, towards the camera, the camera eases back and does not turn
 *  - dash: Flashcut aimed 10° beside an enemy lands, 25° beside misses; one who leaves after the press is missed;
 *    a hit brings it back in 1.2 s, a miss rests in full
 *
 *   npx tsx scripts/mark-check.ts      (MARK_ONLY=lock,shields,aim,camera,passed,dash; SMOKE_URL to test a running server)
 */
import { KEY } from './lib/keys';
import type { SpellId } from '../src/game/types';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const ONLY = process.env.MARK_ONLY?.split(',');
let failed = false;
const check = (pass: boolean, m: string, detail = ''): void => {
  if (!pass) failed = true;
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${m}${detail ? ` (${detail})` : ''}`);
};
/** Aimed skills, by a weapon that casts them. */
const AIMED: Record<string, SpellId[]> = {
  staff: ['starfall', 'zoltraak', 'rasengan', 'thunder', 'beam'],
  katana: ['flashcut', 'petal', 'skyclap', 'galedraw', 'moonfang'],
  twinblades: ['thunderstep', 'swallow', 'wake', 'windshear'],
  spear: ['skybolt', 'heron', 'undertow'],
  greataxe: ['sunfall'],
  longsword: ['shieldrush', 'verdict', 'sunder'],
};

async function main(): Promise<void> {
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.MARK_PORT ?? 4197));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  const run = <T = unknown>(js: string): Promise<T> => debug<T>(page, js);
  const step = (n: number): Promise<unknown> => run(`__a.step(${n}, { render: false }).then(() => 0)`);
  const want = (name: string): boolean => !ONLY || ONLY.includes(name);
  const yaw = async (): Promise<number> => (await run<{ yaw: number }>('__a.cameraState()')).yaw;
  const distance = async (): Promise<number> => run<number>('(() => { const c = __a.cameraState(); return c.distance; })()');
  const cooldown = (id: string): Promise<number> => run<number>(`__a.state().cooldowns.${id}`);
  const spawn = async (x: number, z: number): Promise<number> => (await run<number[]>(`__a.training.spawn('sentinel', ${x}, ${z})`))[0];
  /** Hero at (0, 30) facing -z, the camera behind it, nobody about. */
  const reset = async (weapon?: string): Promise<void> => {
    await run(`(async () => {
      __a.verbs.unlock(); __a.training.clear(); __a.elements.clear(); __a.vfx.clear();
      ${weapon ? `__a.builds.wield('${weapon}');` : ''}
      __a.teleport(0, 30); __a.arts.face(Math.PI);
      await __a.step(100, { render: false });
      __a.teleport(0, 30); __a.arts.face(Math.PI);
      await __a.step(2);
    })()`);
  };
  const cursor = async (x: number, z: number): Promise<void> => {
    const at = await run<{ clientX: number; clientY: number } | null>(`__a.aim.cursor(${x}, ${z})`);
    if (at) await page.mouse.move(at.clientX, at.clientY);
    await step(3);
  };

  try {
    await openGame(page, url, 'play=1&training=1&seed=178&debug=1&mute=1&weapon=katana');
    await waitForPlaying(page, { timeout: 180_000 });
    await run(`(async () => {
      __a.builds.plain(true); __a.settings.set('graphics.fpsCap', 0); __a.training.panel(false);
      __a.training.toggle('infiniteFocus', true); __a.training.toggle('godMode', true); __a.training.toggle('freezeDummies', true);
      __a.pause(); await __a.step(60);
    })()`);

    if (want('lock')) {
      await reset('katana');
      await spawn(6, 26);
      await step(2);
      const at = await run<{ clientX: number; clientY: number }>('__a.aim.project(6, 1, 26)');
      await page.mouse.move(at.clientX, at.clientY);
      await step(3);
      await page.mouse.click(at.clientX, at.clientY, { button: 'middle' });
      let last = await yaw();
      const first = last;
      let fastest = 0;
      const follow = async (n: number): Promise<void> => {
        for (let i = 0; i < n; i++) {
          await step(1);
          const now = await yaw();
          fastest = Math.max(fastest, Math.abs(Math.atan2(Math.sin(now - last), Math.cos(now - last))));
          last = now;
        }
      };
      await follow(60);
      check(Math.abs(last - first) > 0.3, 'middle click: the camera turns to the locked enemy', `${(((last - first) * 180) / Math.PI).toFixed(0)}°`);
      // Through them and out the other side: the view comes about after the dash.
      await run(`__a.cast('flashcut', { target: { x: 12, z: 22 }, charge: 1 })`);
      await follow(120);
      const seen = await run<{ clientX: number; clientY: number } | null>('__a.aim.project(6, 1, 26)');
      check(seen !== null && Math.abs(seen.clientX - 640) < 330 && seen.clientY > 0 && seen.clientY < 720, 'after a dash past them they are in the middle of the view again', seen ? `x ${Math.round(seen.clientX)} of 1280` : 'off');
      check(fastest < 0.1, 'and it never snaps', `${((fastest * 180) / Math.PI).toFixed(1)}° in one frame at most`);
      await run(`__a.training.toggle('noCooldowns', false)`);
      await run(`__a.training.playstyle('thunder')`);
      await step(5);
      await run(`__a.cast('silence', { target: { x: 0, z: 0 }, charge: 1 })`);
      await step(70);
      await page.keyboard.press(KEY.skill5);
      await step(2);
      const words = await page.locator('.damage-number.resting').allTextContents();
      check(words.some((w) => /^Silence on cooldown/.test(w)), 'a resting skill says so over the head', words.join(' | '));
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape').catch(() => undefined);
      await run(`(() => { if (__a.state().mode !== 'playing') __a.settings.close(); })()`);
    }
    // The rest tests the mark by itself.
    await run(`__a.settings.set('controls.cameraFollowsMark', false)`);

    if (want('shields')) {
      await run(`(async () => { __a.training.toggle('noCooldowns', false); __a.training.toggle('godMode', false); __a.training.clear(); __a.training.playstyle('thunder'); await __a.rival.start('plain', 'middle'); __a.rival.force({ idle: true, drill: 'stand' }); await __a.step(110, { render: false }); })()`);
      const strike = async (shield: string | null, far: number, wait: number): Promise<number> => {
        await run(`(async () => { __a.rival.fresh(); __a.rival.force({ idle: true, drill: 'stand' }); await __a.step(20, { render: false }); const r = __a.rival.state().player; __a.rival.force({ at: { x: r.x, z: r.z - ${far} } }); ${shield ? `__a.rival.force({ press: '${shield}', hold: 2 });` : ''} await __a.step(${wait}, { render: false }); __a.cast('thunderstep', { target: { x: r.x, z: r.z - 20 }, charge: 1 }); await __a.step(45, { render: false }); })()`);
        return cooldown('thunderstep');
      };
      const open = await strike(null, 10.6, 30);
      const domed = await strike('cloister', 10.6, 50);
      const held = await strike('mirror', 5, 40);
      const timed = await strike('mirror', 5, 4);
      check(open > 3, 'Thunderstep that ends short of somebody rests in full', `${open.toFixed(1)} s`);
      check(domed <= 1.2, 'the same one into their Cloister comes back', `${domed.toFixed(1)} s`);
      check(held <= 1.2, 'and into a held mirror', `${held.toFixed(1)} s`);
      check(timed > 3, 'a mirror raised just in time ends the row', `${timed.toFixed(1)} s`);
      await run(`(() => { __a.rival.stop(); __a.training.playstyle('plain'); __a.training.toggle('godMode', true); })()`);
      await step(10);
      await page.keyboard.down(KEY.skill7);
      await step(90);
      const up = await run<{ up: { id: string } | null }>('__a.guards.state()');
      await page.keyboard.up(KEY.skill7);
      await step(2);
      const down = await run<{ up: { id: string } | null }>('__a.guards.state()');
      check(up.up?.id === 'mirror' && down.up === null, 'Rune Mirror stands while its key is held, and goes with it');
      await page.keyboard.press('KeyE');
      await step(3);
      const near = await run<{ x: number; z: number }>('(() => { const p = __a.state().player.pos; return { x: p.x, z: p.z }; })()');
      await cursor(near.x, near.z - 4);
      const fan = (await run<{ preview: { radius: number } | null }>('__a.aim.state()')).preview?.radius ?? 0;
      check(fan >= 26, 'the Barrage shows its whole length with the cursor 4 m away', `${fan.toFixed(1)} m`);
      await page.keyboard.press('KeyE');
      await run(`__a.training.toggle('noCooldowns', true)`);
    }

    if (want('aim')) {
      await run(`__a.training.toggle('noCooldowns', true)`);
      const wrong: string[] = [];
      let n = 0;
      for (const [weapon, arts] of Object.entries(AIMED)) {
        for (const art of arts) {
          await reset(weapon);
          // Marked, to the left; the cursor ahead.
          const id = await spawn(-7, 28);
          await step(2);
          await run(`__a.verbs.lock(${id})`);
          const there = await spawn(0.5, 22);
          await cursor(0.5, 22);
          const hp = (): Promise<number[]> => run<number[]>(`[${there}, ${id}].map((i) => { const e = __a.state().enemies.find((x) => x.id === i); return e ? e.hp : 0; })`);
          const before = await hp();
          // Quick: cast with nothing but the cursor to go by.
          await run(`__a.cast('${art}', { charge: 0.2 })`);
          await step(12);
          const facing = await run<number>('__a.state().locomotion.facing');
          const off = Math.abs(Math.atan2(Math.sin(facing - Math.PI), Math.cos(facing - Math.PI)));
          await step(110);
          const after = await hp();
          const lost = before.map((v, i) => v - after[i]);
          n++;
          if (off > 0.35 || lost[0] <= 0 || lost[1] > 0) wrong.push(`${art}: ${((off * 180) / Math.PI).toFixed(0)}° off, ${lost[0].toFixed(0)} to the one under the cursor, ${lost[1].toFixed(0)} to the mark`);
          await run('__a.training.resetStats()');
        }
      }
      check(wrong.length === 0, `an enemy marked on the left, the cursor ahead: all ${n} skills go to the cursor`, wrong.join('; '));
    }

    if (want('passed')) {
      await reset('katana');
      const id = await spawn(0, 28);
      await step(2);
      await run(`__a.verbs.lock(${id})`);
      await step(60);
      const before = [await yaw(), await distance()];
      // Through them: they stand behind, towards the camera.
      await run(`__a.cast('flashcut', { target: { x: 0, z: 18 }, charge: 1 })`);
      await step(120);
      const after = [await yaw(), await distance()];
      const seen = await run<{ clientX: number; clientY: number } | null>('__a.aim.project(0, 1, 28)');
      check(Math.abs(after[0] - before[0]) < 1e-3 && after[1] > before[1] + 0.8, 'past the marked enemy the camera eases back without turning', `${before[1].toFixed(1)} → ${after[1].toFixed(1)} m`);
      check(seen !== null && seen.clientY > 0 && seen.clientY < 720, 'and they are still on the screen', seen ? `y ${Math.round(seen.clientY)} of 720` : 'off');
    }

    if (want('camera')) {
      await reset('katana');
      const from = await yaw();
      let most = 0;
      for (const [x, z] of [[9, 30], [6, 36], [-6, 36], [-9, 30]]) {
        await run('__a.training.clear()');
        const id = await spawn(x, z);
        await step(2);
        await run(`__a.verbs.lock(${id})`);
        await step(60);
        most = Math.max(most, Math.abs((await yaw()) - from));
      }
      check(most < 1e-3, 'a marked enemy on any side does not turn the camera', `${((most * 180) / Math.PI).toFixed(2)}°`);
      // The key: once, then it lets go.
      await page.keyboard.press(KEY.lookAtMark);
      await step(45);
      const s = await run<{ clientX: number } | null>('__a.aim.project(-9, 1, 30)');
      check(s !== null && Math.abs(s.clientX - 640) < 130, '4 turns the camera to the marked enemy', `screen x ${s ? Math.round(s.clientX) : 'off'} of 1280`);
      const looked = await yaw();
      await run('__a.teleport(0, 22)');
      await step(60);
      check(Math.abs((await yaw()) - looked) < 1e-3, 'and then lets go');
      await run(`__a.settings.set('controls.cameraFollowsMark', true)`);
      await step(90);
      check(Math.abs((await yaw()) - looked) > 0.1, 'with the setting on it follows the mark');
      await run(`__a.settings.set('controls.cameraFollowsMark', false)`);
    }

    if (want('dash')) {
      await run(`__a.training.toggle('noCooldowns', false)`);
      const at = (deg: number, d: number): [number, number] => [Math.sin((deg * Math.PI) / 180) * d, 30 - Math.cos((deg * Math.PI) / 180) * d];
      const dash = async (deg: number, leave = false): Promise<{ hits: number; rest: number }> => {
        await reset('katana');
        for (let i = 0; i < 12 && (await cooldown('flashcut')) > 0; i++) await step(60);
        const [x, z] = at(deg, 8);
        await spawn(x, z);
        await step(2);
        await run(`__a.cast('flashcut', { target: { x: 0, z: 18 }, charge: 1 })`);
        if (leave) {
          await step(6);
          await run('__a.training.clear()');
          await spawn(...at(deg + 40, 8));
        }
        let rest = 0;
        for (let i = 0; i < 80; i++) {
          await step(1);
          const b = await run<{ running: unknown }>('__a.blades.state()');
          if (b.running === null) break;
        }
        rest = await cooldown('flashcut');
        return { hits: (await run<{ last: { hits: number } }>('__a.blades.state()')).last.hits, rest };
      };
      const near = await dash(10);
      const wide = await dash(25);
      const gone = await dash(10, true);
      check(near.hits === 1, 'Flashcut aimed 10° beside an enemy lands');
      check(wide.hits === 0, 'aimed 25° beside, it misses');
      check(gone.hits === 0, 'one who left after the press is missed: the dash does not follow');
      check(near.rest > 2.5, 'a hit does not bring it back: it is one long step', `${near.rest.toFixed(2)} s`);
      // Thunderstep: three in a row, then it rests.
      const rests: number[] = [];
      const left: (string | null)[] = [];
      await reset('katana');
      await spawn(0, 27);
      for (let i = 0; i < 3; i++) {
        await run(`(async () => { __a.teleport(0, 30); __a.arts.face(Math.PI); await __a.step(4); })()`);
        for (let k = 0; k < 90 && (await cooldown('thunderstep')) > 0; k++) await step(2);
        await run(`__a.cast('thunderstep', { target: { x: 0, z: 20 }, charge: 1 })`);
        for (let k = 0; k < 80; k++) {
          await step(1);
          if ((await run<{ running: unknown }>('__a.blades.state()')).running === null) break;
        }
        rests.push(await cooldown('thunderstep'));
        left.push(await run<string | null>(`document.querySelector('.spell-slot[data-spell="thunderstep"]')?.dataset.row ?? null`));
      }
      check(rests[0] <= 1.2 && rests[1] <= 1.2 && rests[2] > 3, 'Thunderstep comes back after a hit, three in a row, then rests', rests.map((r) => r.toFixed(1)).join(' '));
      check(left.map((l) => l?.[0]).join() === '1,2,0', 'and a tick lights on its icon for each', left.join(' '));
      check(wide.rest > 2.5, 'a miss rests in full', `${wide.rest.toFixed(2)} s`);
    }
    check(errors.length === 0, 'no console errors', errors.slice(0, 3).join(' | '));
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  process.exit(failed ? 1 : 0);
}

void main();
