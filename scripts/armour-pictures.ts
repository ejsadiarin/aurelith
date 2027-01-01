/**
 * #295: the small picture of each suit for the smith's shelf and the backpack: helmet and breast from the front, out of the armour lab.
 *   LOOK_URL=<a vite dev server> npx tsx scripts/armour-pictures.ts [suit…]   → public/assets/icons/suit-<id>.webp
 */
import sharp from 'sharp';
import type { Pane } from '../src/debug/armourLab';
import { SUIT_IDS } from '../src/game/suits';
import { closeBrowser, launchChromium } from './lib/harness';

const { LOOK_URL = 'http://127.0.0.1:5203' } = process.env;
const SIZE = 512;
/** The sheet's window: three quarters, from above the plume to the belt. */
const pane: Pane = { turn: -0.5, axis: 683, from: [683 - 165, -32, 330, 330], box: [0, 0, SIZE, SIZE] };
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 700, height: 700 } });
for (const suit of process.argv.length > 2 ? process.argv.slice(2) : SUIT_IDS) {
  const shoot = async (plain: string): Promise<Buffer> => {
    await page.goto(`${LOOK_URL}/armour-lab.html?suit=/assets/models/armour/${suit}&pictures=webp${plain}`);
    await page.waitForFunction('window.__armour?.ready', null, { timeout: 60_000 });
    await page.evaluate(`window.__armour.draw(${JSON.stringify([pane])}, ${SIZE}, ${SIZE})`);
    return Buffer.from((await page.evaluate("document.querySelector('canvas').toDataURL('image/png')") as string).split(',')[1], 'base64');
  };
  const [seen, mask] = [await shoot(''), await shoot('&plain')];
  const [rgb, key] = await Promise.all([seen, mask].map((b) => sharp(b).removeAlpha().raw().toBuffer()));
  const out = Buffer.alloc(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    const ground = key[i * 3] > 200 && key[i * 3 + 1] < 60 && key[i * 3 + 2] > 200;
    out.set([rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2], ground ? 0 : 255], i * 4);
  }
  const { size } = await sharp(out, { raw: { width: SIZE, height: SIZE, channels: 4 } }).resize(160).webp({ quality: 86 }).toFile(`public/assets/icons/suit-${suit}.webp`);
  console.log(suit, size, 'bytes');
}
await closeBrowser(browser);
process.exit(0);
