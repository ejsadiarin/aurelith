/**
 * #283: the legs on a slope, in the hero lab: knee angles, feet over the ground and a row of frames from the side.
 *   LOOK_URL=http://127.0.0.1:5203 npx tsx scripts/slope-look.ts <tag> [seraphine|elian] [run,walk,sprint,stand,side] [-20,0,20]  (VIEW=front: from ahead, #287)  → .shots/slope/<tag>-<hero>-<gait>.jpg
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, launchChromium } from './lib/harness';

const [tag = 'now', hero = 'seraphine', gaits = 'run,walk', degrees = '-20,-10,0,10,20'] = process.argv.slice(2);
const SPEED: Record<string, number> = { walk: 1.45, jog: 5.2, run: 8, stand: 0, side: 8, 'stand-side': 0, stairs: 8, climb: 1.45 };
const [W, H, N] = [260, 330, 9];
mkdirSync('.shots/slope', { recursive: true });
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.on('pageerror', (e) => console.log('error', e.message));
await page.goto(`${process.env.LOOK_URL ?? 'http://127.0.0.1:5203'}/hero-lab.html?rig=vrm&hero=${hero}&class=ranger`);
await page.waitForFunction('window.__lab?.ready', null, { timeout: 60000 });
interface Reading { min: number; max: number; stance: number; sink: number; float: number; slide: number; hips: number; stretch: number }
for (const gait of gaits.split(',')) {
  const tiles: sharp.OverlayOptions[] = [];
  const list = degrees.split(',').map(Number);
  for (const [row, deg] of list.entries()) {
    const reading = await page.evaluate(`window.__lab.walkSlope(${JSON.stringify({ deg, speed: SPEED[gait], side: gait === 'side' || gait === 'stand-side', steps: gait === 'stairs' || gait === 'climb', front: process.env.VIEW === 'front' })})`) as Reading;
    console.log(tag, hero, gait, `${deg}°`, Object.entries(reading).map(([k, v]) => `${k} ${v}`).join('  '));
    for (let i = 0; i < N; i++) {
      await page.evaluate(`window.__lab.step(${gait.startsWith('stand') ? 0.5 : gait === 'walk' || gait === 'climb' ? 0.1 : 0.0667})`);
      tiles.push({ input: await page.screenshot({ type: 'jpeg', quality: 90 }), left: i * W, top: row * H });
    }
  }
  await sharp({ create: { width: W * N, height: H * list.length, channels: 3, background: '#000' } }).composite(tiles).jpeg({ quality: 86 }).toFile(`.shots/slope/${tag}-${hero}-${gait}.jpg`);
}
await closeBrowser(browser);
process.exit(0);
