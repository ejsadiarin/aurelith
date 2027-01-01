/**
 * #287: the knees when a run ends, in the hero lab: how far each stands outside the line from hip to ankle (cm), and a row of frames from ahead.
 *   LOOK_URL=http://127.0.0.1:5203 npx tsx scripts/stop-look.ts <tag> [seraphine,elian]  → .shots/stop/<tag>-<hero>.jpg
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, launchChromium } from './lib/harness';

const [tag = 'now', heroes = 'seraphine,elian'] = process.argv.slice(2);
const [W, H] = [260, 330];
mkdirSync('.shots/stop', { recursive: true });
const browser = await launchChromium();
await Promise.all(heroes.split(',').map(async (hero) => {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', (e) => console.log('error', e.message));
  await page.goto(`${process.env.LOOK_URL ?? 'http://127.0.0.1:5203'}/hero-lab.html?rig=vrm&hero=${hero}&class=ranger`);
  await page.waitForFunction('window.__lab?.ready', null, { timeout: 60000 });
  const tiles: sharp.OverlayOptions[] = [];
  // A run may end at any point of the stride.
  const phases = [1, 1.11, 1.22, 1.33, 1.44, 1.55];
  for (const [row, seconds] of phases.entries()) {
    const ways = await page.evaluate(`window.__lab.runAndStop({ speed: 8, seconds: ${seconds}, after: 2.5 })`) as number[][];
    const most = [0, 1].map((n) => Math.max(...ways.map((w) => w[n])).toFixed(1));
    const end = ways[ways.length - 1].map((v) => v.toFixed(1));
    console.log(tag, hero, `after ${seconds} s`, `most out: left ${most[0]} right ${most[1]}`, `at the end: left ${end[0]} right ${end[1]}`);
    for (const [col, after] of [0.1, 0.2, 0.35, 0.5, 0.8, 2.4].entries()) {
      await page.evaluate(`window.__lab.runAndStop({ speed: 8, seconds: ${seconds}, after: ${after} }); window.__lab.follow({ x: 5, y: 0.9, z: 0 }); window.__lab.step(0.017)`);
      tiles.push({ input: await page.screenshot({ type: 'jpeg', quality: 90 }), left: col * W, top: row * H });
    }
  }
  await sharp({ create: { width: W * 6, height: H * phases.length, channels: 3, background: '#000' } }).composite(tiles).jpeg({ quality: 86 }).toFile(`.shots/stop/${tag}-${hero}.jpg`);
}));
await closeBrowser(browser);
process.exit(0);
