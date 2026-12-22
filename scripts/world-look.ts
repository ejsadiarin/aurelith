/**
 * Four valley poses in one sheet, with fps (#78): npx tsx scripts/world-look.ts [name]
 * → .shots/matter/<name>.jpg
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const name = process.argv[2] ?? 'world';
/** name, hero x z, camera eye and target (y over the hero's ground). */
const POSES: Array<[string, [number, number], number[], number[]]> = [
  ['start', [0, 12], [0, 6, 24], [0, 3, -10]],
  ['grove', [-24, 20], [-10, 3.6, 30], [-32, 3.4, 10]],
  ['tide', [30, 2], [22, 6, 14], [44, 4, -10]],
  ['whisperwood', [-150, -120], [-150, 7, -92], [-156, 4, -150]],
];
const preview = await startPreview(Number(process.env.LAB_PORT ?? 4341));
const browser = await launchChromium(false);
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = captureErrors(page);
try {
  mkdirSync('.shots/matter', { recursive: true });
  await openGame(page, preview.url, 'play=1&sandbox=1&seed=5&debug=1&mute=1');
  await waitForPlaying(page, { timeout: 120_000 });
  await page.addStyleTag({ content: 'body > *:not(#game-root), #game-root > *:not(canvas) { visibility: hidden !important; }' });
  await debug(page, "(() => { __a.settings.preset('high'); __a.settings.set('graphics.fpsCap', 0); })()");
  const out: Buffer[] = [];
  for (const [pose, [x, z], eye, look] of POSES) {
    await debug(page, `__a.teleport(${x}, ${z})`);
    const y = await debug<number>(page, `__a.terrain.heightAt(${x}, ${z})`);
    const at = (p: number[]): string => `{ x: ${p[0]}, y: ${y + p[1]}, z: ${p[2]} }`;
    await debug(page, `__a.camera(${at(eye)}, ${at(look)})`);
    await page.waitForTimeout(2400);
    const s = await debug<{ fps: number; drawCalls: number }>(page, '__a.state()');
    console.log(`${pose} ${s.fps.toFixed(0)} fps · ${s.drawCalls} draws`);
    out.push(await sharp(await page.screenshot({ type: 'png' })).resize(1000).toBuffer());
  }
  await sharp({ create: { width: 2000, height: 1126, channels: 3, background: '#000' } })
    .composite(out.map((input, i) => ({ input, left: (i % 2) * 1000, top: (i >> 1) * 563 })))
    .jpeg({ quality: 86 })
    .toFile(`.shots/matter/${name}.jpg`);
  if (errors.length) console.log('ERRORS', errors.slice(0, 3).join('\n').slice(0, 1200));
} finally {
  await closeBrowser(browser);
  await preview.stop();
}
process.exit(0);
