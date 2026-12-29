/**
 * The mouse outside a fight (#244, #246), with real buttons in Lastlight and the Training Grounds: a left click on somebody some way off
 * walks there and talks, on nothing it does not swing, with an enemy about it strikes; the middle button with nobody there locks the view
 * behind the hero, on foot; a right click on an enemy marks them, a right drag does not.
 * Usage: npm run hand:check   (SMOKE_URL: a preview that is up)
 */
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

let failed = 0;
const check = (ok: boolean, text: string): void => {
  if (!ok) failed++;
  console.log(`${ok ? '  ✓' : '  ✗ FAIL'} ${text}`);
};
const preview = process.env.SMOKE_URL ? null : await startPreview();
const url = process.env.SMOKE_URL ?? preview!.url;
const browser = await launchChromium();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  const d = <T,>(js: string): Promise<T> => debug<T>(page, js);
  const step = (n: number): Promise<unknown> => d(`(async () => { await __a.step(${Math.max(1, n - 1)}, { render: false }); await __a.step(1); })()`);
  const at = (x: number, y: number, z: number): Promise<{ clientX: number; clientY: number } | null> => d(`__a.aim.project(${x}, ${y}, ${z})`);
  const click = async (button: 'left' | 'middle' | 'right'): Promise<void> => {
    await page.mouse.down({ button });
    await page.mouse.up({ button });
    await step(2);
  };
  const talks = (): Promise<boolean> => d(`!document.querySelector('#dialogue').classList.contains('hidden')`);
  const pos = (): Promise<{ x: number; y: number; z: number }> => d('__a.state().player.pos');
  const swings = (): Promise<number> => d('__a.verbs.state().attack.swings');

  await openGame(page, url, 'play=1&sandbox=1&seed=5&debug=1&mute=1&quality=low');
  await waitForPlaying(page, { timeout: 90_000 });
  await d('(async () => { __a.pause(); __a.stance.force("rest", true); await __a.step(30, { render: false }); })()');
  // Somebody of the town, 7 m ahead with nothing between.
  const folk = await d<Array<{ id: number; x: number; z: number }>>('__a.village.townsfolk()');
  let met = false;
  let far = 0;
  for (const one of folk) {
    await d(`(async () => { __a.teleport(${one.x}, ${one.z + 7}); __a.view({ yaw: 0, pitch: 0.35 }); await __a.step(20, { render: false }); await __a.step(2); })()`);
    const now = (await d<typeof folk>('__a.village.townsfolk()')).find((f) => f.id === one.id)!;
    const me = await pos();
    far = Math.hypot(now.x - me.x, now.z - me.z);
    const p = await at(now.x, me.y + 1, now.z);
    if (!p || far < 4) continue;
    await page.mouse.move(p.clientX, p.clientY);
    await click('left');
    for (let i = 0; i < 40 && !met; i++) {
      await step(10);
      met = await talks();
    }
    if (met) break;
  }
  check(met, `a left click on somebody ${far.toFixed(1)} m off goes there and talks`);
  if (met) await page.keyboard.press('Escape');
  await step(20);

  const talker = await pos();
  await d(`(async () => { __a.teleport(${talker.x}, ${talker.z + 40}); __a.view({ yaw: 0, pitch: 0.35 }); await __a.step(400, { render: false }); await __a.step(2); })()`);
  await page.mouse.move(700, 420);
  let before = await swings();
  await click('left');
  check((await swings()) === before, 'a left click on nothing, weapon put away, does not swing');
  await page.keyboard.press('KeyV');
  await step(2);
  check((await swings()) > before, 'V strikes all the same');
  await step(120);

  // The view.
  const yaw = (): Promise<number> => d('__a.view().yaw');
  const run = async (key: string): Promise<number> => {
    const from = await yaw();
    await page.keyboard.down(key);
    await step(90);
    await page.keyboard.up(key);
    await step(20);
    return Math.abs((await yaw()) - from);
  };
  await step(60);
  const chosen = (): Promise<number> => d('__a.cameraState().chosen');
  const stands = (): Promise<number> => d('__a.cameraState().distance');
  const wheel = async (delta: number, times: number): Promise<void> => {
    for (let i = 0; i < times; i++) {
      await page.mouse.wheel(0, delta);
      await step(3);
    }
  };
  const loose = await run('KeyA');
  await wheel(100, 2);
  const own = await chosen();
  await page.mouse.move(700, 300);
  await click('middle');
  await step(60);
  const held = await run('KeyA');
  const back = await run('KeyS');
  // #249: one distance, whatever it was before; the wheel still zooms, also in a turn, and the old one comes back.
  const locked = await chosen();
  const there = await stands();
  await wheel(100, 2);
  const out = await chosen();
  await wheel(-100, 4);
  const near = await chosen();
  const from = await yaw();
  await page.keyboard.down('KeyA');
  for (let i = 0; i < 9; i++) {
    await page.mouse.wheel(0, i % 2 ? 100 : -100);
    await step(10);
  }
  await page.keyboard.up('KeyA');
  await step(30);
  const zooming = Math.abs((await yaw()) - from);
  check(Math.abs(locked - own) > 2 && Math.abs(there - locked) < 0.4, `the locked view comes to its own distance (${own.toFixed(1)} m chosen, ${there.toFixed(1)} m locked)`);
  check(out > locked + 1 && near < locked - 1, `the wheel zooms in a locked view (${near.toFixed(1)} to ${out.toFixed(1)} m)`);
  check(zooming > 0.6, `zooming does not hold up the turn (${zooming.toFixed(2)} rad)`);
  check(loose < 0.02 && held > 0.6, `middle click with nobody there: the view turns with the hero (${loose.toFixed(2)} rad free, ${held.toFixed(2)} locked)`);
  check(back < 0.5, `running at the camera does not swing it about (${back.toFixed(2)} rad)`);
  // #249: a dash toward the camera brings the view round behind it, and S held goes on the same way.
  await step(80);
  const was = { yaw: await yaw(), at: await pos() };
  await page.keyboard.down('KeyS');
  await page.keyboard.press('ShiftLeft');
  await step(60);
  const one = { yaw: await yaw(), at: await pos() };
  await step(60);
  const two = await pos();
  await page.keyboard.up('KeyS');
  const swung = Math.abs(Math.atan2(Math.sin(one.yaw - was.yaw), Math.cos(one.yaw - was.yaw)));
  const on = ((one.at.x - was.at.x) * (two.x - one.at.x) + (one.at.z - was.at.z) * (two.z - one.at.z)) / (Math.hypot(one.at.x - was.at.x, one.at.z - was.at.z) * Math.hypot(two.x - one.at.x, two.z - one.at.z) || 1);
  check(swung > 2.8, `a dash back swings the locked view round within a second (${swung.toFixed(2)} rad)`);
  check(on > 0.95, `and the key held keeps its way (${on.toFixed(2)})`);
  await step(20);
  await click('middle');
  await step(60);
  check((await run('KeyA')) < 0.02, 'a second middle click lets the view go');
  check(Math.abs((await chosen()) - own) < 0.01, 'and the distance chosen before is back');

  await openGame(page, url, 'play=1&training=1&seed=5&debug=1&mute=1&quality=low');
  await waitForPlaying(page, { timeout: 90_000 });
  // #254: the horse comes in the Training Grounds too, and carries the hero at a gallop.
  await d('(async () => { __a.pause(); __a.training.panel(false); __a.training.clear(); __a.teleport(0, 30); await __a.step(20); })()');
  const seated = (): Promise<number> => d('__a.motion.seated()');
  for (let i = 0; i < 20 && (await seated()) === 0; i++) {
    // Its body loads behind the scenes.
    if (i > 0) await page.waitForTimeout(500);
    await page.keyboard.press('KeyM');
    await step(60);
  }
  const up = await seated();
  const start = await pos();
  await page.keyboard.down('KeyW');
  await page.keyboard.down('ShiftLeft');
  await step(120);
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.up('KeyW');
  const now = await pos();
  await page.keyboard.press('KeyM');
  await step(90);
  const rode = Math.hypot(now.x - start.x, now.z - start.z);
  check(up === 1 && rode > 8 && (await seated()) === 0, `the horse comes in the Training Grounds, gallops and lets the hero off (seated ${up}, ${rode.toFixed(0)} m)`);
  await d(`(async () => { __a.pause(); __a.training.panel(false); __a.training.clear(); __a.teleport(0, 18); __a.training.spawn('sentinel', 0, 10); __a.view({ yaw: 0, pitch: 0.4 }); await __a.step(90, { render: false }); await __a.step(2); })()`);
  const lock = (): Promise<number | null> => d('__a.verbs.state().lock');
  // #249: a view locked before the fight, then an enemy marked and let go: its distance is still there.
  await d('(async () => { __a.teleport(0, 60); await __a.step(10); })()');
  await click('middle');
  const before249 = await d<number>('__a.cameraState().chosen');
  // #254: also with the weapon drawn and in a fight's mood, as long as nobody is there.
  await d('(async () => { __a.training.clear(); await __a.step(20); })()');
  await d("__a.cast('beam')");
  await step(40);
  const drawn = await d<{ fight: boolean; drawn: number }>('({ fight: __a.state().inCombat, drawn: __a.stance.state().drawn })');
  await click('middle');
  const free = await d<number>('__a.cameraState().chosen');
  await click('middle');
  const again = await d<number>('__a.cameraState().chosen');
  check(drawn.fight && drawn.drawn === 1 && free !== before249 && again === before249 && (await lock()) === null, `weapon drawn and nobody there: the middle click still locks the view and lets it go (${free.toFixed(1)}, ${again.toFixed(1)} m; ${JSON.stringify(drawn)})`);
  await d('(async () => { __a.training.spawn("sentinel", 0, 10); await __a.step(20); })()');
  await d('(async () => { __a.teleport(0, 18); __a.view({ yaw: 0, pitch: 0.4 }); await __a.step(90, { render: false }); await __a.step(2); })()');
  const e = await d<{ pos: { x: number; y: number; z: number } }>('__a.state().enemies[0]');
  const p = (await at(e.pos.x, e.pos.y + 1, e.pos.z))!;
  await page.mouse.move(p.clientX, p.clientY);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(p.clientX + 60, p.clientY, { steps: 4 });
  await page.mouse.move(p.clientX, p.clientY, { steps: 4 });
  await page.mouse.up({ button: 'right' });
  await step(2);
  const dragged = await lock();
  await click('right');
  check(dragged === null && (await lock()) !== null, 'a right click on an enemy marks them; a right drag over them does not');
  await click('middle');
  check((await lock()) === null, 'middle click lets the mark go');
  check((await d<number>('__a.cameraState().chosen')) === before249, `after the mark the locked view has its distance again (${before249.toFixed(1)} m)`);
  before = await swings();
  await click('left');
  check((await swings()) > before, 'with an enemy there the left click strikes');
  check(errors.length === 0, `no console errors ${errors.slice(0, 3).join(' | ')}`);
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
console.log(failed ? `HAND FAIL (${failed})` : 'HAND PASS');
process.exit(failed ? 1 : 0);
