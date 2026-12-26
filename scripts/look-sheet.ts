/**
 * Many created heroes on one sheet, as the creator shows them (#155): npx tsx scripts/look-sheet.ts [seed] (own preview, or SMOKE_URL)
 * → .shots/creator/sheet-{body,face}.jpg: every hairstyle once, the rest at random. Then the frame rate of a created hero beside Seraphine's.
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, debug, launchChromium, startPreview, waitForPlaying } from './lib/harness';
import { HAIRS, type Look, randomLook } from '../src/game/looks';
import { rand, setSeed } from '../src/core/rng';

const preview = process.env.SMOKE_URL ? null : await startPreview(4362);
const url = process.env.SMOKE_URL ?? preview!.url;
mkdirSync('.shots/creator', { recursive: true });
setSeed(Number(process.argv[2] ?? 11));
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(`${url}/?mute=1&debug=1`);
await page.waitForFunction("document.querySelector('#btn-begin')?.offsetParent", null, { timeout: 60_000 });
await page.click('#btn-begin');
await page.click('.hero-option[data-own]');
await page.addStyleTag({ content: '.creator-stage canvas { background: #c9d6dc } .creator-stage::before, .creator-turn, .perf-hud { display: none !important }' });
const looks: Look[] = Array.from({ length: 12 }, (_, i) => ({ ...randomLook(rand, i < 6 ? 'female' : 'male'), hair: Object.keys(HAIRS[i < 6 ? 'female' : 'male'])[i % 6] }));
const [W, H] = [280, 460];
for (const view of ['body', 'face'] as const) {
  const tiles: sharp.OverlayOptions[] = [];
  await debug(page, `__a.creator.view('${view}')`);
  for (const [i, look] of looks.entries()) {
    await debug(page, `__a.creator.set(${JSON.stringify(look)})`);
    await page.waitForTimeout(i ? 500 : 1600);
    const box = (await page.locator('#creator canvas').boundingBox())!;
    const w = Math.round((box.height * W) / H);
    const input = await sharp(await page.screenshot({ clip: { x: box.x + (box.width - w) / 2, y: box.y, width: w, height: box.height } })).resize(W, H).toBuffer();
    tiles.push({ input, left: (i % 6) * W, top: Math.floor(i / 6) * H });
  }
  await sharp({ create: { width: W * 6, height: H * 2, channels: 3, background: '#000' } }).composite(tiles).jpeg({ quality: 88 }).toFile(`.shots/creator/sheet-${view}.jpg`);
}
await page.goto(`${url}/?play=1&training=1&debug=1&mute=1&seed=1&hero=seraphine`);
await waitForPlaying(page, { timeout: 60_000 });
await debug(page, "__a.settings.set('graphics.fpsCap', 0)");
const own = { gender: 'female', race: 'elf', skin: 'fair', hair: 'waves', outfit: 'mage' };
for (const [name, look] of [['Seraphine', null], ['created', own], ['Seraphine', null], ['created', own]] as const) {
  await debug(page, `__a.creator.wear(${JSON.stringify(look)})`);
  await page.waitForTimeout(4500);
  console.log(name, JSON.stringify(await debug(page, '(() => { const s = __a.state(); return { fps: s.fps, p50: s.p50, p95: s.p95, draws: s.drawCalls, triangles: s.hero.triangles, worn: __a.creator.state().worn }; })()')));
}
await closeBrowser(browser);
await preview?.stop();
process.exit(0);
