/**
 * Four poses of the Hollow Court in one sheet, with fps (#152): npx tsx scripts/court-look.ts [name]
 * → .shots/court/<name>.jpg   (LOOK_URL a running preview)
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const name = process.argv[2] ?? 'court';
const X = 400;
const Z = -300;
/** name, camera eye and target from the middle of the floor. */
const POSES: Array<[string, number[], number[]]> = [
  ['entry', [0, 2.6, 41], [0, 7, -20]],
  ['above', [26, 34, 44], [0, 0, -4]],
  ['knights', [-22, 2.4, -16], [-50, 6, -22]],
  ['ring', [8, 2, -22], [0, 17, -64]],
];
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
const errors = captureErrors(page);
try {
  mkdirSync('.shots/court', { recursive: true });
  await openGame(page, process.env.LOOK_URL ?? 'http://127.0.0.1:4171', 'play=1&sandbox=1&seed=5&debug=1&mute=1');
  await waitForPlaying(page, { timeout: 90_000 });
  await page.addStyleTag({ content: 'body > *:not(#game-root), #game-root > *:not(canvas) { visibility: hidden !important; }' });
  await debug(page, `(() => { __a.settings.preset('high'); __a.settings.set('graphics.fpsCap', 0); __a.teleport(${X}, ${Z + 34}); })()`);
  await page.waitForTimeout(3000);
  const y = await debug<number>(page, `__a.terrain.heightAt(${X}, ${Z})`);
  const out: Buffer[] = [];
  for (const [pose, eye, look] of POSES) {
    const at = (p: number[]): string => `{ x: ${X + p[0]}, y: ${y + p[1]}, z: ${Z + p[2]} }`;
    await debug(page, `__a.camera(${at(eye)}, ${at(look)})`);
    await page.waitForTimeout(1500);
    const s = await debug<{ fps: number; drawCalls: number }>(page, '__a.state()');
    console.log(`${pose} ${s.fps.toFixed(0)} fps · ${s.drawCalls} draws`);
    out.push(await sharp(await page.screenshot({ type: 'png' })).resize(1000, 562).toBuffer());
  }
  await sharp({ create: { width: 2000, height: 1124, channels: 3, background: '#000' } })
    .composite(out.map((input, i) => ({ input, left: (i % 2) * 1000, top: (i >> 1) * 562 })))
    .jpeg({ quality: 88 })
    .toFile(`.shots/court/${name}.jpg`);
  if (errors.length) console.log('ERRORS', errors.slice(0, 3).join('\n').slice(0, 1600));
} finally {
  await closeBrowser(browser);
}
process.exit(0);
