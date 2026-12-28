/**
 * The camera (#68), on a production preview and the GPU, with real mouse drags
 * and wheel, fixed steps:
 *
 *  - right-drag turns and pitches from -20° to 80° (invert Y flips it), and the
 *    angle stays while walking and click-to-moving;
 *  - the wheel zooms 16 m → 0.9 m, eased, finer close up; at the face the head
 *    fills about half the frame, unclipped;
 *  - locked on, the wheel rests, both stay in view and the chosen distance comes back (#229);
 *  - from a close-up, a lock, an attack or a cast eases back and returns;
 *  - circling the slab, a house and a tree: never under the ground or behind a wall.
 *
 *   npm run camera:check   (CAMERA_PORT=4214, CAMERA_ONLY=pitch,zoom,lock,walls,shots, CAMERA_SHOTS=0)
 */
import { mkdirSync, statSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const OUT = 'docs/shots/68';
const SHOTS = process.env.CAMERA_SHOTS !== '0';
const ONLY = process.env.CAMERA_ONLY?.split(',') ?? null;
const want = (name: string): boolean => !ONLY || ONLY.includes(name);
const DEG = 180 / Math.PI;
/** Radians per pixel of right drag (InputController), at sensitivity 1. */
const YAW_PX = 0.0045;
const PITCH_PX = 0.0028;

interface Cam {
  yaw: number;
  pitch: number;
  viewPitch: number;
  chosen: number;
  distance: number;
  blocked: number;
  fov: number;
  near: number;
  position: number[];
  headNdc: number[];
  headFill: number;
  headDistance: number;
  clearance: number;
  lineClear: boolean;
  lineHit: number[] | null;
  pivot: number[];
}

let failed = false;
const check = (good: boolean, message: string): void => {
  if (!good) failed = true;
  console.log(`${good ? 'camera:' : 'FAIL'} ${message}`);
};

const cam = (page: Page): Promise<Cam> => debug<Cam>(page, '__a.cameraState()');
const step = (page: Page, n: number, render = false): Promise<unknown> => debug(page, `(async () => { await __a.step(${n}${render ? '' : ', { render: false }'}); })()`);

/** A real right-button drag, split so it never leaves the window. */
async function drag(page: Page, dx: number, dy: number): Promise<void> {
  const parts = Math.max(1, Math.ceil(Math.max(Math.abs(dx) / 500, Math.abs(dy) / 300)));
  for (let i = 0; i < parts; i++) {
    const x = 640 - dx / parts / 2;
    const y = 360 - dy / parts / 2;
    await page.mouse.move(x, y);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(x + dx / parts, y + dy / parts, { steps: 4 });
    await page.mouse.up({ button: 'right' });
  }
}

/** Drag until the camera stands at `yaw` / `pitch`. */
async function look(page: Page, yaw: number, pitch: number): Promise<void> {
  const now = await cam(page);
  const turn = Math.atan2(Math.sin(yaw - now.yaw), Math.cos(yaw - now.yaw));
  await drag(page, -turn / YAW_PX, (pitch - now.pitch) / PITCH_PX);
}

async function wheel(page: Page, notches: number): Promise<void> {
  await page.mouse.move(640, 360);
  for (let i = 0; i < Math.abs(notches); i++) await page.mouse.wheel(0, 100 * Math.sign(notches));
  // The wheel is delivered asynchronously; let it land before stepping.
  await page.waitForTimeout(60);
}

async function training(page: Page, url: string, query = ''): Promise<void> {
  await openGame(page, url, `play=1&training=1&seed=5&debug=1&mute=1${query}`);
  await waitForPlaying(page, { timeout: 120_000 });
  await debug(page, `(async () => {
    for (const t of ['noCooldowns', 'infiniteFocus', 'godMode', 'freezeDummies']) __a.training.toggle(t, true);
    __a.training.clear();
    __a.teleport(0, 20);
    __a.arts.face(Math.PI);
    __a.pause();
    await __a.step(60);
  })()`);
}

async function pitch(page: Page): Promise<void> {
  await drag(page, 0, -900);
  await step(page, 60);
  const low = await cam(page);
  check(Math.abs(low.pitch * DEG + 46) < 0.5 && Math.abs(low.viewPitch * DEG + 46) < 3, `drag up: pitch ${(low.pitch * DEG).toFixed(1)}°, lens ${(-low.viewPitch * DEG).toFixed(1)}° above level`);
  check(low.clearance > 0.3 && low.lineClear, `looking up, the camera stays over the ground (${low.clearance.toFixed(2)} m over it, distance ${low.distance.toFixed(1)} m)`);
  check(Math.abs(low.headNdc[0]) < 0.9 && Math.abs(low.headNdc[1]) < 0.95, `the hero stays in the frame looking up (head at y ${low.headNdc[1].toFixed(2)})`);
  // #238: the low place: near the ground, close to the body, all of it in the picture.
  await look(page, 0, -0.32);
  await step(page, 60);
  const legs = await cam(page);
  const away = Math.hypot(legs.position[0] - legs.pivot[0], legs.position[2] - legs.pivot[2]);
  check(legs.clearance > 0.25 && legs.clearance < 0.6 && away > 1.4 && away < 2.6 && Math.abs(legs.headNdc[1]) < 0.95, `looking up from afar the camera stands beside the legs (${legs.clearance.toFixed(2)} m high, ${away.toFixed(1)} m away, head at y ${legs.headNdc[1].toFixed(2)})`);
  await drag(page, 0, 900);
  await step(page, 60);
  const high = await cam(page);
  check(Math.abs(high.pitch * DEG - 80) < 0.5 && Math.abs(high.viewPitch * DEG - 80) < 3, `drag down: pitch ${(high.pitch * DEG).toFixed(1)}°, lens ${(high.viewPitch * DEG).toFixed(1)}° down`);
  const before = await cam(page);
  await drag(page, 200, 0);
  await step(page, 10);
  const turned = await cam(page);
  check(Math.abs(turned.yaw - before.yaw + 200 * YAW_PX) < 0.02, `drag right turns ${((turned.yaw - before.yaw) * DEG).toFixed(0)}°`);

  await debug(page, "__a.settings.set('controls.invertY', true)");
  await drag(page, 0, 100);
  await step(page, 10);
  const inverted = await cam(page);
  check(inverted.pitch < turned.pitch - 0.2, `invert Y flips the drag (${(turned.pitch * DEG).toFixed(0)}° → ${(inverted.pitch * DEG).toFixed(0)}°)`);
  await debug(page, "__a.settings.set('controls.invertY', false)");

  await look(page, 0.6, 0.7);
  await step(page, 30);
  const chosen = await cam(page);
  await page.keyboard.down('w');
  await step(page, 90);
  await page.keyboard.up('w');
  const walked = await cam(page);
  check(walked.pitch === chosen.pitch && walked.yaw === chosen.yaw, 'walking keeps the angle');
  await debug(page, "__a.settings.set('controls.clickToMove', true)");
  // Click-to-move for 4 s: the old 2 s re-centre stays away once the player has chosen a view.
  await page.mouse.click(1000, 420);
  await step(page, 240);
  const ran = await cam(page);
  check(ran.pitch === chosen.pitch && ran.yaw === chosen.yaw, 'a click-to-move run keeps the angle');
}

async function zoom(page: Page): Promise<void> {
  await debug(page, '__a.teleport(0, 20)');
  await look(page, 0, 0.26);
  await wheel(page, 20);
  await step(page, 90);
  check(Math.abs((await cam(page)).distance - 16) < 0.05, 'the wheel goes out to 16 m');
  await wheel(page, -1);
  await step(page, 3);
  const mid = await cam(page);
  check(mid.distance < 15.9 && mid.distance > mid.chosen + 0.3, `zoom is eased (${mid.distance.toFixed(2)} m on the way to ${mid.chosen.toFixed(2)} m)`);
  const steps: number[] = [mid.chosen];
  for (let i = 0; i < 17; i++) {
    await wheel(page, -1);
    steps.push((await cam(page)).chosen);
  }
  const deltas = steps.slice(1).map((d, i) => steps[i] - d).filter((d) => d > 1e-6);
  check(deltas.every((d, i) => i === 0 || d <= deltas[i - 1] + 1e-6) && steps.at(-1) === 0.9, `finer steps close up (${deltas[0].toFixed(2)} m → ${deltas.at(-1)!.toFixed(2)} m), down to ${steps.at(-1)} m`);
  const facing = await debug<number>(page, '__a.state().player.facing ?? Math.PI');
  await look(page, facing, 0.02);
  await step(page, 120, true);
  const face = await cam(page);
  check(Math.abs(face.distance - 0.9) < 0.02, `closest zoom ${face.distance.toFixed(2)} m`);
  check(face.headFill > 0.4 && face.headFill < 0.75, `the head fills ${(face.headFill * 100).toFixed(0)}% of the height`);
  check(Math.hypot(face.headNdc[0], face.headNdc[1]) < 0.2, `the look-at is on the face (ndc ${face.headNdc.map((v) => v.toFixed(2)).join(', ')})`);
  check(face.headDistance - 0.18 > face.near && face.fov < 31, `unclipped: face ${face.headDistance.toFixed(2)} m from the eye, near ${face.near}, fov ${face.fov.toFixed(0)}°`);
}

/** Locked on, and from a close-up. */
async function lock(page: Page): Promise<void> {
  await debug(page, `(async () => {
    __a.builds.wield('staff');
    __a.teleport(0, 20); __a.arts.face(Math.PI);
    __a.training.clear();
    __a.training.spawn('sentinel', 0, 12); __a.training.spawn('sentinel', 3, 12);
    await __a.step(30);
  })()`);
  await look(page, 0, 0.26);
  await wheel(page, 20);
  await wheel(page, -4);
  await step(page, 90);
  const lockId = (): Promise<number | null> => debug<number | null>(page, '__a.verbs.state().lock');
  await debug(page, '__a.verbs.lock()');
  await step(page, 30);
  const first = await lockId();
  // #229: the game chooses the distance; the wheel rests, both stay in view, and the player's own comes back.
  const before = await cam(page);
  await wheel(page, -3);
  await step(page, 30);
  check(first !== null && (await lockId()) === first && (await cam(page)).chosen === before.chosen, `locked on, the wheel rests (${before.chosen.toFixed(1)} m stays chosen) and the target stays`);
  const seen: string[] = [];
  let inView = true;
  for (const d of [2, 8, 14, 20]) {
    await debug(page, `(() => { const e = __a.state().enemies.find((f) => f.id === ${first}); __a.teleport(e.pos.x, e.pos.z + ${d}); })()`);
    await step(page, 150);
    const at = await cam(page);
    const foe = await debug<{ clientX: number; clientY: number }>(page, `(() => { const e = __a.state().enemies.find((f) => f.id === ${first}); return __a.aim.project(e.pos.x, 1.2, e.pos.z); })()`);
    const size = page.viewportSize()!;
    const there = foe.clientX > size.width * 0.05 && foe.clientX < size.width * 0.95 && foe.clientY > size.height * 0.05 && foe.clientY < size.height * 0.9;
    if (!there || Math.abs(at.headNdc[0]) > 0.9 || Math.abs(at.headNdc[1]) > 0.9 || (await lockId()) !== first) inView = false;
    seen.push(`${d} m: ${at.distance.toFixed(1)}`);
  }
  check(inView, `both in view, the camera so far back (${seen.join(' · ')})`);
  await debug(page, '__a.verbs.unlock()');
  await step(page, 150);
  check(Math.abs((await cam(page)).distance - before.chosen) < 0.3, `unlocked, the chosen distance is back (${(await cam(page)).distance.toFixed(1)} m)`);
  await debug(page, '__a.teleport(0, 20)');
  await wheel(page, -20);
  await step(page, 150);

  const eased = async (name: string, act: () => Promise<void>, end: () => Promise<unknown> = async () => {}): Promise<void> => {
    check(Math.abs((await cam(page)).distance - 0.9) < 0.05, `${name}: starts at the face`);
    await act();
    await step(page, 45);
    const out = await cam(page);
    check(out.distance > 4 && out.chosen === 0.9, `${name}: eases back to ${out.distance.toFixed(1)} m`);
    await end();
    await step(page, 420);
    const back = await cam(page);
    check(Math.abs(back.distance - 0.9) < 0.05, `${name}: returns to ${back.distance.toFixed(2)} m`);
  };
  await eased(
    'lock-on',
    () => debug(page, '__a.verbs.lock()'),
    () => debug(page, '__a.verbs.unlock()'),
  );
  await eased('basic attack', () => debug(page, '__a.verbs.press()'));
  await eased(
    'cast',
    () => page.keyboard.press('q'),
    () => page.keyboard.press('Escape'),
  );
}

/** Circle the hero's surroundings with real drags; the camera stays in the open. */
async function walls(page: Page): Promise<void> {
  await debug(page, '__a.training.clear()');
  await wheel(page, 20);
  await wheel(page, -3);
  const spots: [string, number, number][] = [
    ['slab foot', 0, -28],
    ['house', 31.5, 8],
    ['talus slope', 9, -29],
    ['tree', -34, 0],
  ];
  for (const [name, x, z] of spots) {
    // From above: onto the talus or the floor, never inside the rock.
    await debug(page, `__a.teleport(${x}, ${z}, 6)`);
    await step(page, 30);
    let under = Infinity;
    let through = 0;
    let pulled = 0;
    for (const p of [-0.35, 0.1, 0.55]) {
      await look(page, 0, p);
      for (let i = 0; i < 12; i++) {
        await drag(page, -(Math.PI / 6) / YAW_PX, 0);
        await step(page, 8);
        const c = await cam(page);
        under = Math.min(under, c.clearance);
        if (!c.lineClear) through++;
        if (process.env.CAMERA_DEBUG && (!c.lineClear || c.clearance <= 0.2))
          console.log(name, p, i, c.clearance.toFixed(2), c.lineHit, c.blocked.toFixed(2), c.position.map((v) => v.toFixed(2)).join(), c.pivot.map((v) => v.toFixed(2)).join());
        if (c.blocked > 0.5) pulled++;
      }
    }
    check(under > 0.2 && through === 0, `${name}: 36 angles, lowest ${under.toFixed(2)} m over the ground, ${through} through a wall, pulled in at ${pulled}`);
    if (name === 'slab foot' || name === 'house') check(pulled > 0, `${name}: something did draw the camera in`);
  }
  await debug(page, '__a.teleport(0, 20)');
  await step(page, 120);
  const open = await cam(page);
  check(open.blocked < 0.1, `in the open it slides back out (${open.blocked.toFixed(2)} m still taken)`);
}

async function shoot(page: Page, name: string): Promise<void> {
  await step(page, 4, true);
  await debug(page, '__a.screenshotReady(2)');
  const file = `${OUT}/${name}.jpg`;
  await page.screenshot({ path: file, type: 'jpeg', quality: 84 });
  check(statSync(file).size < 300_000, `${file} ${(statSync(file).size / 1024).toFixed(0)} KB`);
}

async function shots(page: Page, url: string): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  for (const hero of ['seraphine', 'elian']) {
    await training(page, url, `&hero=${hero}`);
    await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #game-root canvas { visibility: visible !important; }' });
    await wheel(page, -20);
    await look(page, Math.PI + 0.12, 0.03);
    await step(page, 150, true);
    await shoot(page, `face-${hero}-front`);
    await look(page, -Math.PI / 2 - 0.15, 0.03);
    await step(page, 60, true);
    await shoot(page, `face-${hero}-side`);
    if (hero !== 'seraphine') continue;
    await wheel(page, 8);
    await look(page, 0.5, 1.4);
    await step(page, 90);
    await shoot(page, 'top-down');
    // Beside the big tree, looking up past it to the sky.
    await debug(page, '__a.teleport(-31, -9)');
    await wheel(page, 5);
    await look(page, 1.15, -0.35);
    await step(page, 150);
    await shoot(page, 'low-tree');
    await debug(page, '__a.teleport(6, -12)');
    await look(page, 0.35, -0.35);
    await step(page, 150);
    await shoot(page, 'low-cliff');
  }
}

async function main(): Promise<void> {
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.CAMERA_PORT ?? 4214));
  const url = preview?.url ?? process.env.SMOKE_URL!;
  const browser = await launchChromium();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = captureErrors(page);
    await training(page, url);
    if (want('pitch')) await pitch(page);
    if (want('zoom')) await zoom(page);
    if (want('lock')) await lock(page);
    if (want('walls')) await walls(page);
    if (want('shots') && SHOTS) await shots(page, url);
    check(errors.length === 0, `no console errors ${errors.join(' | ')}`);
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  if (failed) process.exitCode = 1;
}

await main();
