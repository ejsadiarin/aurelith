/**
 * Clothes in motion (#155): LAB_URL=… npx tsx scripts/wear-look.ts <her|him> </file.vrm> <out> [moments…]
 * Standing, walking, running, striking, rolling, in columns; from before, the side and behind, in rows → .shots/look/<out>.jpg, one browser, a few seconds.
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, launchChromium } from './lib/harness';

const [who, file, out, ...only] = process.argv.slice(2);
/** weapon, speed (m/s), seconds before, an action, then the moments to picture (s after each other) */
const SCENES: Record<string, [string, number, number, string | null, number[]]> = {
  stand: ['katana', 0, 1.2, null, [0.1]],
  walk: ['katana', 1.6, 1.0, null, [0.1, 0.25]],
  run: ['katana', 6, 1.2, null, [0.05, 0.12, 0.12, 0.12]],
  flashcut: ['katana', 0, 0.6, 'flashcut', [0.2, 0.15, 0.2]],
  petal: ['katana', 0, 0.6, 'petal', [0.2, 0.2, 0.2]],
  roll: ['katana', 0, 0.6, 'roll', [0.12, 0.12, 0.12, 0.2]],
};
const [W, H, AT] = [300, 380, [35, 90, 150]];
mkdirSync('.shots/look', { recursive: true });
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.on('pageerror', (e) => console.log('page error', String(e).slice(0, 300)));
await page.goto(`${process.env.LAB_URL ?? 'http://localhost:5181'}/hero-lab.html?hero=${who === 'him' ? 'elian' : 'seraphine'}&vrm=${file}&bg=%23c4c8ce&hud=0`);
await page.waitForFunction('window.__lab?.ready', null, { timeout: 40_000 });
const tiles: sharp.OverlayOptions[] = [];
let column = 0;
for (const [name, [weapon, speed, before, action, moments]] of Object.entries(SCENES)) {
  if (only.length && !only.includes(name)) continue;
  await page.evaluate(`(() => { __lab.tone(1.05); const m = __lab.slots[0].mage; m.setWeapon('${weapon}'); m.setStance('${action ? 'ready' : 'rest'}', true); __lab.turn(0); __lab.drive({ speed: ${speed} }); __lab.step(${before}); ${action ? `__lab.perform('${action}');` : ''} })()`);
  for (const wait of moments) {
    await page.evaluate(`__lab.step(${wait})`);
    for (const [row, turn] of AT.entries()) {
      const a = (turn * Math.PI) / 180;
      await page.evaluate(`(() => { const p = __lab.slots[0].mage.root.position; __lab.camera({ x: p.x + ${Math.sin(a) * 9}, y: 1.3, z: p.z + ${Math.cos(a) * 9} }, { x: p.x, y: 0.98, z: p.z }, 15); })()`);
      tiles.push({ input: await page.screenshot(), left: column * W, top: row * H });
    }
    column += 1;
  }
  await page.evaluate('(() => { __lab.drive({ speed: 0 }); __lab.step(1.2); })()');
}
await sharp({ create: { width: W * column, height: H * AT.length, channels: 3, background: '#000' } }).composite(tiles).jpeg({ quality: 88 }).toFile(`.shots/look/${out}.jpg`);
await closeBrowser(browser);
process.exit(0);
