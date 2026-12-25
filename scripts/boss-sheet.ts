/**
 * Sheets of the Warden's moves from the boss lab (#152), needs `vite` on LAB_URL:
 *   npx tsx scripts/boss-sheet.ts "reap:front:0.3,0.62,1.0,1.13,1.2,1.3,1.75,2.5" "idle:bust:1"
 * LAB_BOSS=blade: the Faceless Blade (#161).
 * → .shots/boss/<move>-<view>.jpg
 */
import { mkdirSync } from 'node:fs';
import { closeBrowser, launchChromium } from './lib/harness';

mkdirSync('.shots/boss', { recursive: true });
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on('console', (m) => { if (m.type() === 'error') console.log('page:', m.text().slice(0, 700)); });
page.on('pageerror', (e) => console.log('page error:', String(e).slice(0, 700)));
try {
  await page.goto(`${process.env.LAB_URL ?? 'http://127.0.0.1:5181'}/boss-lab.html?${process.env.LAB_BOSS ? `boss=${process.env.LAB_BOSS}` : ''}${process.env.LAB_MODEL ? `&model=${process.env.LAB_MODEL}` : ''}`);
  await page.addStyleTag({ content: 'vite-error-overlay{display:none}' });
  await page.waitForFunction('window.__lab', null, { timeout: 20_000 });
  for (const what of process.argv.slice(2)) {
    const [move, view = 'front', times = '1', cols] = what.split(':');
    const list = times.split(',').map(Number);
    await page.evaluate(`__lab.sheet('${move}', ${JSON.stringify(list)}, '${view}', ${cols ?? Math.min(4, list.length)})`);
    await page.screenshot({ path: `.shots/boss/${move}-${view}.jpg`, type: 'jpeg', quality: 88 });
    console.log(`.shots/boss/${move}-${view}.jpg`);
  }
} finally {
  await closeBrowser(browser);
}
process.exit(0);
