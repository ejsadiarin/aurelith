/**
 * The Warden's entrance, moment by moment, in one sheet (#152): npx tsx scripts/entrance-look.ts [name]
 * → .shots/court/<name>.jpg   (LOOK_URL a running preview, LOOK_AT seconds, comma separated)
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const name = process.argv[2] ?? 'entrance';
const AT = (process.env.LOOK_AT ?? '1.6,2.3,2.9,3.8,4.6,5.6,6.6,7.3,7.8,8.08,8.6,9.1,9.6,11.2,12.6').split(',').map(Number);
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = captureErrors(page);
try {
  mkdirSync('.shots/court', { recursive: true });
  await openGame(page, process.env.LOOK_URL ?? 'http://127.0.0.1:4171', 'play=1&sandbox=1&seed=5&debug=1&mute=1');
  await waitForPlaying(page, { timeout: 90_000 });
  await debug(page, "(() => { __a.settings.preset('high'); __a.pause(); __a.boss.begin(); })()");
  const out: Buffer[] = [];
  let frame = 0;
  for (const at of AT) {
    const to = Math.round(at * 60);
    await debug(page, `(async () => { await __a.step(${to - frame}); })()`);
    frame = to;
    out.push(await sharp(await page.screenshot({ type: 'png' })).resize(800, 450).toBuffer());
  }
  console.log(JSON.stringify(await debug(page, '__a.boss.state()')));
  await sharp({ create: { width: 2400, height: Math.ceil(out.length / 3) * 450, channels: 3, background: '#000' } })
    .composite(out.map((input, i) => ({ input, left: (i % 3) * 800, top: Math.floor(i / 3) * 450 })))
    .jpeg({ quality: 86 })
    .toFile(`.shots/court/${name}.jpg`);
  if (errors.length) console.log('ERRORS', errors.slice(0, 3).join('\n').slice(0, 1600));
} finally {
  await closeBrowser(browser);
}
process.exit(0);
