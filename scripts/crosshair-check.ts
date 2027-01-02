/**
 * The crosshair of the Training Grounds (#305) and the tuning hub (#306), played: it comes with an enemy, a Zoltraak aimed 10 degrees
 * beside a marked dummy misses and one on it hits at the height aimed at, the katana's blow, slash, dash and the evade go along it, the hero
 * runs sideways facing it, a panel and Alt give the mouse back, and it goes when nobody is left. Every dial is back after leaving.
 * The mouse is fed in pixels through `__a.crosshair.move`, the way `pointermove` takes; the browser's own lock is tried first.
 * Usage: npm run crosshair:check   (SMOKE_URL: a preview that is up; CROSSHAIR_SHOTS=dir: pictures)
 */
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { wield } from './lib/wield';
import { CROSSHAIR, CROSSHAIR_RULE } from '../src/game/crosshair';

interface At { x: number; y: number; z: number }
interface Cross { on: boolean; framed: boolean; share: number; held: boolean; over: number | null; aim: At | null; facing: number }
interface Rig { yaw: number; viewPitch: number; position: number[]; headNdc: number[]; distance: number; chosen: number }

let failed = 0;
const check = (ok: boolean, text: string): void => {
  if (!ok) failed++;
  console.log(`${ok ? '  ✓' : '  ✗ FAIL'} ${text}`);
};
const DEG = Math.PI / 180;
const off = (a: number, b: number): number => Math.atan2(Math.sin(a - b), Math.cos(a - b)) / DEG;
const shots = process.env.CROSSHAIR_SHOTS;
const preview = process.env.SMOKE_URL ? null : await startPreview();
const browser = await launchChromium();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = captureErrors(page);
  const d = <T,>(js: string): Promise<T> => debug<T>(page, js);
  /** Every frame looks up the aim: the camera's own matrices are enough, nothing has to be drawn. */
  const step = (n: number): Promise<unknown> => d(`__a.step(${n}, { render: false })`);
  const cross = (): Promise<Cross> => d('__a.crosshair.state()');
  const rig = (): Promise<Rig> => d('__a.cameraState()');
  const hero = (): Promise<At> => d('__a.state().player.pos');
  const hits = (): Promise<number> => d('__a.training.stats().hits');
  const shot = async (name: string): Promise<void> => {
    if (!shots) return;
    await d('__a.step(2)');
    await page.screenshot({ path: `${shots}/${name}.jpg`, type: 'jpeg', quality: 88 });
  };
  /** Turn the view with the mouse until the crosshair lies on a point, then `beside` degrees to the right of it. */
  const aim = async (to: At, beside = 0): Promise<void> => {
    for (let i = 0; i < 9; i++) {
      const { position: [x, y, z], yaw, viewPitch } = await rig();
      const left = i === 8 ? -beside * DEG : Math.atan2(-(to.x - x), -(to.z - z)) - yaw;
      const down = i === 8 ? 0 : Math.atan2(y - to.y, Math.hypot(to.x - x, to.z - z)) - viewPitch;
      // A hand moves in many small steps, the browser leaves out great leaps.
      const turn = -Math.atan2(Math.sin(left), Math.cos(left)) / CROSSHAIR.sensitivity;
      for (let k = 0; k < 4; k++) await d(`__a.crosshair.move(${turn / 4}, ${down / CROSSHAIR.sensitivity / 4})`);
      await step(1);
    }
    await step(20);
  };
  const clean = async (): Promise<At> => {
    await d(`(async () => { __a.training.clear(); __a.verbs.unlock(); __a.teleport(0, 20); await __a.step(40, { render: false }); })()`);
    return hero();
  };
  const dummy = async (x: number, z: number): Promise<{ id: number; at: At }> => {
    const [id] = await d<number[]>(`__a.training.spawn('sentinel', ${x}, ${z})`);
    await step(20);
    const { pos } = (await d<Array<{ id: number; pos: At }>>('__a.state().enemies')).find((e) => e.id === id)!;
    await d('__a.training.resetStats()');
    return { id, at: { x: pos.x, y: pos.y + 1, z: pos.z } };
  };
  const click = async (): Promise<void> => {
    await page.mouse.down();
    await step(2);
    await page.mouse.up();
  };
  /** From the hero to a point, seen from above. */
  const way = (from: At, to: At): number => Math.atan2(to.x - from.x, to.z - from.z);

  await openGame(page, process.env.SMOKE_URL ?? preview!.url, 'play=1&training=1&weapon=staff&seed=5&debug=1&mute=1&quality=low&crosshair=auto');
  await waitForPlaying(page, { timeout: 90_000 });
  await d("(() => { __a.pause(); __a.settings.set('controls.castMode', 'click'); __a.training.toggle('freezeDummies', true); })()");

  // ---- when
  let p = await clean();
  await page.mouse.move(600, 500);
  await page.keyboard.press('KeyW');
  await step(60);
  const own = await rig();
  check(!(await cross()).framed, 'with nobody near the camera is the free one');
  await shot('free');
  let foe = await dummy(p.x, p.z - 8);
  await page.keyboard.press('KeyW');
  await page.waitForTimeout(300);
  await step(5);
  if ((await cross()).held) {
    // A script's own mouse has no movement while it is held, so the event is made by hand.
    const before = (await rig()).yaw;
    await page.evaluate(() => document.querySelector('canvas')!.dispatchEvent(new PointerEvent('pointermove', { movementX: 100, button: -1, pointerType: 'mouse', bubbles: true })));
    await step(3);
    const turned = (await rig()).yaw - before;
    check(Math.abs(turned + 100 * CROSSHAIR.sensitivity) < 0.02, `the browser gives the mouse, and 100 px to the right turn the view ${(-turned / DEG).toFixed(1)}° to the right`);
    // As Esc does it: nobody asked the game.
    await page.evaluate(() => document.exitPointerLock());
    await page.waitForTimeout(200);
    await page.keyboard.press('KeyW');
    await step(40);
    await page.waitForTimeout(200);
    await step(2);
    const taken = await cross();
    await click();
    await page.waitForTimeout(300);
    await step(5);
    check(!taken.held && !taken.framed && (await cross()).held, 'taken back with Esc it stays with the player until they click into the view');
  } else console.log('  · this browser gives no mouse to a script; it is fed by hand');
  await d('__a.crosshair.pretend()');
  await step(90);
  let c = await cross();
  const view = await rig();
  check(c.on && c.share === 1, 'with an enemy near, the crosshair is on');
  check(Math.abs(view.distance - CROSSHAIR.distance) < 0.1 && view.headNdc[0] < -0.08 && view.headNdc[1] < -0.1, `the camera stands ${view.distance.toFixed(1)} m behind; the hero low and left of the middle (${view.headNdc.map((v) => v.toFixed(2)).join(', ')})`);

  // ---- a shot
  await wield(page, 'zoltraak');
  await d("__a.loadout.set(0, 'zoltraak')");
  const cast = async (key: string): Promise<void> => {
    await page.keyboard.press(key);
    await step(4);
    await click();
  };
  const fire = async (to: At, beside: number): Promise<{ hits: number; miss: number }> => {
    await d('__a.training.resetStats()');
    await aim(to, beside);
    const at = (await cross()).aim!;
    await cast('KeyQ');
    await step(50);
    const flight = await d<{ points: Array<[number, number, number]> } | null>('__a.aim.path().shot');
    // How near the shot came to what was under the crosshair.
    const miss = Math.min(...(flight?.points ?? []).map(([x, y, z]) => Math.hypot(x - at.x, y - at.y, z - at.z)), Infinity);
    await step(60);
    return { hits: await hits(), miss };
  };
  // An uncharged Zoltraak is 3.4 m wide: 10 degrees beside somebody is past them only from some way off.
  p = await clean();
  foe = await dummy(p.x, p.z - 18);
  await d(`__a.verbs.lock(${foe.id})`);
  await step(30);
  const beside = await fire(foe.at, -10);
  check(beside.hits === 0, `Zoltraak 10° to the left of a marked dummy misses (${beside.hits} hits)`);
  await shot('mode');
  const on = await fire(foe.at, 0);
  check(on.hits > 0 && on.miss < 0.5, `Zoltraak on it hits (${on.hits}), and passes ${on.miss.toFixed(2)} m from what is under the crosshair`);
  const sky = await fire({ x: foe.at.x + 6, y: foe.at.y + 6, z: foe.at.z }, 0);
  check(sky.hits === 0 && (await cross()).aim !== null, 'at the open sky there is an aim too, and nobody is hit');

  // ---- blades
  await d("__a.training.playstyle('thunder')");
  await page.waitForTimeout(1500);
  const blade = async (name: string, strike: () => Promise<void>): Promise<void> => {
    p = await clean();
    foe = await dummy(p.x - 2.2, p.z - 1.3);
    await d(`__a.verbs.lock(${foe.id})`);
    await step(60);
    await aim({ x: p.x + 1, y: p.y + 1, z: p.z - 20 });
    c = await cross();
    const want = way(await hero(), c.aim!);
    await strike();
    await step(2);
    const turned = off((await cross()).facing, want);
    check(Math.abs(turned) < 4, `${name} goes along the crosshair (${turned.toFixed(1)}° off), not to the marked dummy at ${off(way(p, foe.at), want).toFixed(0)}°`);
    await step(120);
  };
  await blade("the katana's blow", click);
  await d("__a.loadout.set(0, 'moonfang')");
  const slash = await d<string | null>("__a.loadout.get()[0]");
  await blade(`a slash (${slash})`, () => cast('KeyQ'));
  p = await clean();
  foe = await dummy(p.x, p.z - 2.4);
  await step(60);
  await aim(foe.at);
  await click();
  await step(60);
  check((await hits()) > 0, `the blow lands on a dummy under the crosshair (${await hits()})`);

  // ---- dashes
  await d("__a.loadout.set(0, 'flashcut')");
  const travel = async (name: string, go: () => Promise<void>, least: number): Promise<void> => {
    p = await clean();
    foe = await dummy(p.x - 4, p.z - 8);
    await d(`__a.verbs.lock(${foe.id})`);
    await step(60);
    await aim({ x: p.x + 2, y: p.y + 1, z: p.z - 20 });
    const from = await hero();
    const want = way(from, (await cross()).aim!);
    await go();
    await step(70);
    const to = await hero();
    const far = Math.hypot(to.x - from.x, to.z - from.z);
    check(far > least && Math.abs(off(way(from, to), want)) < 4 && (await hits()) === 0, `${name} goes ${far.toFixed(1)} m along the crosshair (${off(way(from, to), want).toFixed(1)}° off), past the marked dummy`);
  };
  await travel('the dash Flashcut', () => cast('KeyQ'), 6);
  await travel('the evade', () => page.keyboard.press('ShiftLeft'), 2.5);

  // ---- on foot
  p = await clean();
  foe = await dummy(p.x, p.z - 9);
  await step(60);
  await aim({ x: p.x, y: p.y + 1, z: p.z - 20 });
  await page.keyboard.down('KeyA');
  await step(40);
  c = await cross();
  const ran = await hero();
  await page.keyboard.up('KeyA');
  check(p.x - ran.x > 1.5 && Math.abs(off(c.facing, way(ran, c.aim!))) < 8, `A runs ${(p.x - ran.x).toFixed(1)} m to the left, the hero facing the aim (${off(c.facing, way(ran, c.aim!)).toFixed(1)}° off)`);

  // ---- the mouse given back
  const evades = (): Promise<number> => d('__a.verbs.state().dodge.dodges');
  const was = await evades();
  await page.keyboard.down('AltLeft');
  await step(3);
  const alt = await cross();
  await page.keyboard.up('AltLeft');
  await step(20);
  check(!alt.held && !alt.on && alt.framed && (await cross()).on && (await evades()) === was, 'Alt gives the mouse for as long as it is held, and evades nowhere');
  await page.keyboard.press('KeyI');
  await step(3);
  const open = await cross();
  await page.keyboard.press('KeyI');
  await step(30);
  check(!open.held && !open.on && (await cross()).on, 'a panel gives the mouse back, and it returns once that is closed');
  const turnedBefore = (await rig()).yaw;
  await page.keyboard.press('KeyC');
  await page.keyboard.press('KeyC');
  await step(60);
  c = await cross();
  check(!c.framed && !c.held, 'C twice: always, then off');
  await d('__a.crosshair.move(300, 0)');
  check((await rig()).yaw === turnedBefore, 'off, the mouse alone turns nothing');
  await page.keyboard.press('KeyC');
  /** The longest way the camera goes in one frame, and its greatest change from one frame to the next (m). */
  const [most, jolt] = await d<[number, number]>(`(async () => {
    let most = 0, jolt = 0, before = null, last = null;
    for (let i = 0; i < 60; i++) {
      const [x, y, z] = __a.cameraState().position;
      if (last) { const go = [x - last[0], y - last[1], z - last[2]]; most = Math.max(most, Math.hypot(...go)); if (before) jolt = Math.max(jolt, Math.hypot(...go.map((v, k) => v - before[k]))); before = go; }
      last = [x, y, z];
      await __a.step(1, { render: false });
    }
    return [most, jolt];
  })()`);
  check((await cross()).on && most < 0.4 && jolt < 0.12, `C again: by itself in a fight; the camera comes softly (${most.toFixed(2)} m in the quickest frame, ${jolt.toFixed(3)} m from one to the next)`);

  // ---- the hub
  const dials = await d<Record<string, number>>('__a.tuning.read()');
  await page.keyboard.press('F8');
  await step(3);
  const lent = await cross();
  const slider = (await page.locator('[data-dial="distance"] input').boundingBox())!;
  await page.mouse.click(slider.x + slider.width * 0.6, slider.y + slider.height / 2);
  await d("__a.tuning.turn('hitStop', 2)");
  await step(30);
  const stillLent = await cross();
  await page.mouse.click(600, 500);
  await step(90);
  const tuned = await d<Record<string, number>>('__a.tuning.read()');
  const stands = (await rig()).distance;
  check(tuned.distance > dials.distance + 0.5 && Math.abs(stands - tuned.distance) < 0.15 && (await cross()).on, `a slider moved in the fight moves the camera: ${dials.distance} → ${tuned.distance} m, it stands at ${stands.toFixed(1)}`);
  check(!lent.held && lent.framed && !stillLent.held, 'opening the hub gives the mouse, a click into the view takes it again');
  const hub = (await page.locator('#tuning-panel').boundingBox())!;
  check(hub.x > 720 + 60 && hub.y + hub.height <= 900, `the hub leaves the crosshair free and fits the window (from ${Math.round(hub.x)} px, ${Math.round(hub.height)} high)`);
  await click();
  await step(6);
  await shot('hub');
  await page.keyboard.press('F7');
  await step(1);
  check((await d<Record<string, number>>('__a.tuning.read()')).distance === dials.distance, 'F7 flips to set B, still the game’s own');
  await page.keyboard.press('F7');

  // ---- and gone
  await clean();
  await step(Math.round((CROSSHAIR_RULE.linger + 2) * 60));
  c = await cross();
  const after = await rig();
  check(!c.framed && !c.held && c.share === 0 && Math.abs(after.distance - own.distance) < 0.3 && Math.abs(after.viewPitch - own.viewPitch) < 0.03, `nobody left: after ${CROSSHAIR_RULE.linger} s the free camera is back where it was (${after.distance.toFixed(1)} m)`);
  await d("(async () => { __a.settings.set('controls.crosshair', 'always'); __a.start({ sandbox: true }); __a.pause(); await __a.step(30, { render: false }); })()");
  await page.keyboard.press('KeyW');
  await step(30);
  check(!(await cross()).framed, 'outside the Training Grounds there is none, even set to always');
  const left = await d<Record<string, number>>('__a.tuning.read()');
  check(JSON.stringify(left) === JSON.stringify(dials), 'and every dial is what it was');
  check(errors.length === 0, `no errors on the page${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
console.log(failed ? `${failed} FAILED` : 'crosshair:check passed');
process.exit(failed ? 1 : 0);
