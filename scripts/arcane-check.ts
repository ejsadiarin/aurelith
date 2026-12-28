/**
 * Zoltraak and its kin as a kit (production preview, Training Grounds, real keys and mouse, fixed steps): stacks are spent
 * and come back one by one, a click between two casts is kept, a Barrage fires its beams one after another across
 * everyone in its fan, runes are written, Convergence spends them and gives a stack back.
 * Usage: npm run arcane:check   (SMOKE_URL: a preview that is up; ARCANE_SHOTS=0) → docs/shots/zoltraak/
 */
import { KEY } from './lib/keys';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { CHARGES } from '../src/game/content';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

interface Count { left: number; ring: number; resting: boolean }
interface Runes { runes: number[]; last: { enemies: number; circles: number; full: number } }
const OUT = 'docs/shots/zoltraak';
let failed = 0;
const check = (ok: boolean, text: string): void => {
  if (!ok) failed++;
  console.log(`${ok ? '  ✓' : '  ✗ FAIL'} ${text}`);
};
const preview = process.env.SMOKE_URL ? null : await startPreview();
const browser = await launchChromium();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  const d = <T,>(js: string): Promise<T> => debug<T>(page, js);
  const step = (n: number): Promise<unknown> => d(n > 1 ? `(async () => { await __a.step(${n - 1}, { render: false }); await __a.step(1); })()` : '__a.step(1)');
  const count = (id: string): Promise<Count | null> => d(`__a.aim.count('${id}')`);
  const runes = (): Promise<Runes> => d('__a.aim.runes()');
  const hits = async (id: string): Promise<number> => (await d<{ perSpell: { source: string; hits: number }[] }>('__a.training.stats()')).perSpell.find((s) => s.source === id)?.hits ?? 0;
  const shot = async (name: string): Promise<void> => {
    if (process.env.ARCANE_SHOTS === '0') return;
    mkdirSync(OUT, { recursive: true });
    await sharp(await page.screenshot()).jpeg({ quality: 82 }).toFile(`${OUT}/${name}.jpg`);
  };
  const at = async (x: number, z: number, y = 1.02): Promise<void> => {
    const p = await d<{ clientX: number; clientY: number }>(`__a.aim.project(${x}, ${y}, ${z})`);
    await page.mouse.move(p.clientX, p.clientY);
    await step(3);
  };
  const click = async (): Promise<void> => {
    await page.mouse.down();
    await step(1);
    await page.mouse.up();
  };
  const place = async (mobs: number[][]): Promise<void> => {
    await d(`(async () => { __a.training.reset(); __a.training.clear(); __a.verbs.unlock(); __a.teleport(0, 18); ${JSON.stringify(mobs)}.forEach(([x, z]) => __a.training.spawn('sentinel', x, z)); __a.arts.face(Math.PI); await __a.step(500, { render: false }); __a.training.resetStats(); await __a.step(2); })()`);
  };
  await openGame(page, preview?.url ?? process.env.SMOKE_URL!, 'play=1&training=1&seed=17&debug=1&mute=1&hero=seraphine');
  await waitForPlaying(page);
  await d(`(() => { __a.training.panel(false); __a.pause(); __a.settings.set('controls.castMode', 'click'); __a.training.playstyle('plain'); __a.training.toggle('noCooldowns', false); __a.training.toggle('infiniteFocus', true); })()`);

  const STACKS = CHARGES.zoltraak!.stacks;
  const RAIN = CHARGES.zolrain!.stacks;
  // Zoltraak: its stacks, 0.35 s between two, each back by itself.
  await place([[0, 8]]);
  await at(0, 8, 2);
  const left: number[] = [];
  let quickest = Infinity;
  for (let i = 0; i < STACKS; i++) {
    await page.keyboard.press('KeyQ');
    await step(1);
    await click();
    let waited = 1;
    const before = i === 0 ? STACKS : left[i - 1];
    while ((await count('zoltraak'))!.left === before && waited < 40) { await step(1); waited++; }
    if (i > 0) quickest = Math.min(quickest, waited);
    left.push((await count('zoltraak'))!.left);
    if (i === 2) await shot('stacks');
  }
  check(left.join() === Array.from({ length: STACKS }, (_, i) => STACKS - 1 - i).join(), `${STACKS} Zoltraaks, a stack each: ${left.join(' ')}`);
  check(quickest >= 14, `a click right after a cast is kept and goes off after the gap (at the earliest ${quickest} frames later)`);
  check((await count('zoltraak'))!.resting, 'with none left it rests');
  await shot('spent');
  await step(20);
  check((await runes()).runes[0] === STACKS, `each that strikes writes a rune (${(await runes()).runes})`);
  const back: number[] = [];
  for (let i = 0, last = 0; i < 700 && back.length < STACKS; i++) {
    await step(2);
    const now = (await count('zoltraak'))!.left;
    if (now > last) back.push(i * 2);
    last = now;
  }
  check(back.length === STACKS && back[1] - back[0] > 10 && back[STACKS - 1] - back[0] < 240, `they come back one by one, side by side (frames ${back.join(' ')})`);

  // The Barrage: two casts, twelve beams one after another, and everyone in their way.
  await place([[1.7, 10], [-1.7, 9], [2.9, 7.4], [-2.9, 7.4], [9, 8]]);
  await at(0, 6);
  await page.keyboard.press('KeyE');
  // Aiming eases the camera: the cursor is set once it stands.
  await step(70);
  await at(0, 6);
  await shot('barrage-aim');
  const fan = (await d<{ preview: { length: number; radius: number } }>('__a.aim.state()')).preview.radius;
  check(fan >= 26, `the fan runs its whole length (${fan.toFixed(1)} m)`);
  await click();
  const frames: number[] = [];
  for (let i = 0, last = 0; i < 96; i++) {
    await step(1);
    const now = await hits('zoltrain');
    if (now > last) frames.push(i);
    last = now;
    if (i === 14 || i === 40 || i === 60) await shot(`barrage-${i}`);
  }
  const total = await hits('zoltrain');
  check(frames.length >= 7 && frames[frames.length - 1] - frames[0] > 30, `the beams strike one after another (${frames.length} times in ${frames[frames.length - 1] - frames[0]} frames)`);
  check(total >= 8 && total <= 20, `everyone in the fan is struck by some of them, by five at most (${total} hits on four)`);
  check((await count('zoltrain'))!.left === 1, 'one of two casts is left');
  await page.keyboard.press('KeyE');
  await step(2);
  await click();
  await step(70);
  check((await count('zoltrain'))!.resting, 'two casts, then it rests');
  await page.keyboard.press('KeyE');
  await step(20);
  await shot('ring-resting');
  await page.keyboard.press('KeyE');

  // Skyfall: its stacks.
  await place([[0, 8], [2, 9]]);
  await at(0, 8);
  for (let i = 0; i < RAIN; i++) {
    await page.keyboard.press('KeyR');
    await step(2);
    await click();
    await step(26);
    if (i === 1) { await step(18); await shot('skyfall'); }
  }
  check((await count('zolrain'))!.left === 0, `${RAIN} Skyfalls, a stack each`);
  await step(90);
  check((await runes()).runes.length === 2, `Skyfall writes on both (${(await runes()).runes})`);

  // Convergence: five runes, five circles and one from above, and a stack back.
  await place([[0, 8], [3, 7]]);
  await at(0, 8, 2);
  // A Barrage writes the first ones on both, the Zoltraaks the rest.
  await page.keyboard.press('KeyE');
  await step(2);
  await click();
  await step(70);
  for (let i = 0; i < STACKS; i++) {
    await page.keyboard.press('KeyQ');
    await step(2);
    await click();
    await step(24);
  }
  const written = (await runes()).runes;
  const spent = (await count('zoltraak'))!.left;
  await d(`__a.camera({ x: 6, y: 4.6, z: 16 }, { x: 0.8, y: 1.4, z: 8 })`);
  await step(2);
  await shot('runes');
  await d('__a.clearCamera()');
  await step(2);
  await at(0, 8, 2);
  await d('__a.training.resetStats()');
  await page.keyboard.press(KEY.skill4);
  await step(8);
  await click();
  await d(`__a.camera({ x: 8, y: 5.4, z: 18 }, { x: 0.8, y: 2, z: 8 })`);
  await step(34);
  await shot('convergence-open');
  await step(12);
  await shot('convergence-fire');
  await step(9);
  await shot('convergence-last');
  await step(40);
  const ring = (await runes()).last;
  check(written[0] === 5, `written: ${written}`);
  check(ring.enemies === 2 && ring.full >= 1 && ring.circles >= 6, `Convergence: ${JSON.stringify(ring)}`);
  check((await hits('zolring')) === ring.circles + 1, `every circle strikes, and the one from above (${await hits('zolring')})`);
  check((await count('zoltraak'))!.left > spent, `a Zoltraak back (${spent} → ${(await count('zoltraak'))!.left})`);
  check((await runes()).runes.length === 0, 'the runes are spent');
  await d('__a.clearCamera()');

  // Mashed in Training with no cooldowns: the pace holds.
  await place([[0, 8]]);
  await d(`__a.training.toggle('noCooldowns', true)`);
  await at(0, 8, 2);
  const h = await hits('zoltraak');
  for (let i = 0; i < 20; i++) { await page.keyboard.press('KeyQ'); await click(); await step(2); }
  await step(30);
  const mashed = (await hits('zoltraak')) - h;
  check(mashed >= 2 && mashed <= 5, `mashed for a second with No cooldowns: ${mashed} go off`);
  check(errors.length === 0, `no console errors ${errors.slice(0, 2).join(' | ')}`);
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
process.exit(failed ? 1 : 0);
