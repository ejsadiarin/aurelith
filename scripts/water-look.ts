/**
 * The water in pictures (#153): npx tsx scripts/water-look.ts <tag> [pose,pose…]
 * → .shots/water/<tag>-<pose>.jpg and <tag>.jpg, all in one; `fps` as a pose measures the beach.   (LOOK_URL a running preview, LOOK_TIME day|dawn|gold|night, LOOK_HERO elian)
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const tag = process.argv[2] ?? 'water';
const only = process.argv[3]?.split(',');
/** name, camera eye and target. */
const POSES: Array<[string, number[], number[]]> = [
  ['low', [-52, 1.7, 868], [-24, 0.1, 884]],
  ['along', [-62, 5, 872], [-30, 0, 886]],
  ['down', [-50, 7, 868], [-46, -1, 880]],
  ['out', [-30, 4, 866], [-20, 0, 910]],
  // One wave as it stands up, falls and runs on.
  ...[1, 2, 3, 4, 5, 6].map((i): [string, number[], number[]] => [`lip${i}`, [-66, 1.5, 892], [-54, 0.3, 898]]),
];
/** In the water, the player's own camera behind the hero looking out to sea: name, where they start (z), keys held, seconds before the picture, how the camera then looks on (from the hero; none: the player's). */
const ACTS: Array<[string, number, string[], number, number[]?]> = [
  ['wade', 880, ['KeyW'], 2.6],
  ['wade-side', 890, ['KeyD'], 1.8, [2.5, 2, 5]],
  ['stand', 893, [], 2.5, [2.2, 1.2, 3.2]],
  ['ankle', 872, ['KeyW'], 1.7],
  ['swim', 912, ['KeyW'], 3.4],
  ['swim-side', 912, ['KeyW'], 3.4, [4.5, 1.6, -0.5]],
  ['tread', 915, [], 3, [2, 1.4, 3.2]],
  ['sprint', 912, ['KeyW', 'ShiftLeft'], 4, [-4, 2.6, -3.5]],
  ['away', 890, ['KeyD'], 1.6, [5.5, 1.6, -1.5]],
  ['foes', 889, [], 1.6, [3, 2.4, 4]],
  ['wave', 903, [], 1.5, [7, 0.9, 1]],
  ['wet', 902, ['KeyS'], 7.2, [1.5, 0.4, -2.6]],
  ['lake', -640, ['KeyW'], 3, [3.5, 2, -4]],
  ['leap', 914, ['Space'], 0.9, [3.4, 0.8, 2]],
  ['plunge', 914, ['Space'], 3.2, [3.4, 0.8, 2]],
  ['dive', 914, ['KeyW', 'ShiftLeft'], 0.3, [4, 2, 1]],
];
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
const errors = captureErrors(page);
const shots: Buffer[] = [];
const keep = async (name: string): Promise<void> => {
  const png = await page.screenshot({ type: 'png' });
  await sharp(png).jpeg({ quality: 90 }).toFile(`.shots/water/${tag}-${name}.jpg`);
  shots.push(await sharp(png).resize(960, 540).toBuffer());
};
try {
  mkdirSync('.shots/water', { recursive: true });
  await openGame(page, process.env.LOOK_URL ?? 'http://127.0.0.1:4181', `play=1&sandbox=1&seed=1&debug=1&mute=1${process.env.LOOK_HERO ? `&hero=${process.env.LOOK_HERO}&class=warrior` : ''}`);
  await waitForPlaying(page, { timeout: 60_000 });
  await page.addStyleTag({ content: '#aurelith-perf,#ui{display:none!important}' });
  await debug(page, `(() => { __a.settings.preset('high'); __a.settings.set('graphics.timeOfDay','${process.env.LOOK_TIME ?? 'day'}'); __a.settings.set('graphics.fpsCap', 0); __a.teleport(-30, 862); })()`);
  await page.waitForTimeout(4500);
  for (const [name, eye, look] of POSES) {
    if (only && !only.includes(name)) continue;
    await debug(page, `__a.camera({ x: ${eye[0]}, y: ${eye[1]}, z: ${eye[2]} }, { x: ${look[0]}, y: ${look[1]}, z: ${look[2]} })`);
    await page.waitForTimeout(only?.includes('fps') ? 3000 : /^lip[2-9]/.test(name) ? 1150 : 700);
    const s = await debug<{ fps: number; p95: number }>(page, '__a.state()');
    console.log(name, s.fps.toFixed(0), 'fps, p95', s.p95.toFixed(1), 'ms');
    await keep(name);
  }
  const hero = (): Promise<{ x: number; y: number; z: number }> => debug(page, '__a.state().player.pos');
  let turned = false;
  for (const [name, z, keys, seconds, cam] of ACTS) {
    if (!only?.includes(name)) continue;
    if (!turned) {
      // Half round: out to sea.
      await page.mouse.move(400, 300);
      await page.mouse.down({ button: 'right' });
      await page.mouse.move(400 + Math.PI / 0.0045, 300, { steps: 8 });
      await page.mouse.up({ button: 'right' });
      turned = true;
    }
    await debug(page, `(() => { __a.clearCamera(); __a.teleport(${z < 0 ? -60 : -70}, ${z}); __a.arts.face(0); })()`);
    await page.waitForTimeout(500);
    if (name === 'foes') await debug(page, "(() => { for (const x of [-73, -75.5, -67]) __a.spawnEnemy('husk', x, 893); })()");
    if (name === 'leap' || name === 'plunge') await debug(page, '__a.setTimeScale(0.25)');
    for (const key of keys) await page.keyboard.down(key);
    await page.waitForTimeout(seconds * 1000);
    if (cam) {
      const p = await hero();
      await debug(page, `__a.camera({ x: ${p.x + cam[0]}, y: ${p.y + 1.2 + cam[1]}, z: ${p.z + cam[2]} }, { x: ${p.x}, y: ${p.y + 1.1}, z: ${p.z} })`);
      await page.waitForTimeout(60);
    }
    await keep(name);
    console.log(name, JSON.stringify(await debug(page, '__a.water.state()')));
    for (const key of keys) await page.keyboard.up(key);
    await debug(page, '__a.setTimeScale(1)');
  }
  if (shots.length) {
    await sharp({ create: { width: 1920, height: 540 * Math.ceil(shots.length / 2), channels: 3, background: '#000' } })
      .composite(shots.map((input, i) => ({ input, left: (i % 2) * 960, top: (i >> 1) * 540 })))
      .jpeg({ quality: 88 })
      .toFile(`.shots/water/${tag}.jpg`);
  }
  if (errors.length) console.log('ERRORS', errors.slice(0, 3).join('\n').slice(0, 2500));
} finally {
  await closeBrowser(browser);
}
process.exit(0);
