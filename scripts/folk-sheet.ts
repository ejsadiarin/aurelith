/**
 * #283: bodies of the townsfolk and knights in one picture, without the game (folk-lab.html): seconds instead of minutes.
 *   LOOK_URL=<a vite dev server> npx tsx scripts/folk-sheet.ts watch ranked:grey   how they keep watch, salute and march
 *   … folk-sheet.ts round ranked:blue        all round, head, shoulder, boots
 *   … folk-sheet.ts close man,woman      head, chest, back, knees and shoes at 720 px each (#277)
 *   … folk-sheet.ts crew man,husk,ranked:red   everybody in one picture, head and whole body
 *   … folk-sheet.ts line ranked:grey,ranked:blue,guard   side by side, front and back
 * → .shots/folk/<what>-<who>.jpg
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import type { Cell } from '../src/debug/folkLab';
import { closeBrowser, launchChromium } from './lib/harness';

const [what = 'round', list = 'ranked:grey', tag = ''] = process.argv.slice(2);
mkdirSync('.shots/folk', { recursive: true });
const TURNS = [0, 0.7, 1.57, 2.45, 3.14, -0.9];
/** Only knights of rank keep watch; anybody else stands as they do. */
const still = (who: string): Partial<Cell> => (who.startsWith('ranked') ? { clip: 'Watch_Hand', at: 0 } : {});
const sheets: Record<string, (who: string) => { cells: Cell[]; cols: number; w: number; h: number }> = {
  watch: (who) => ({
    cols: 8, w: 250, h: 420,
    cells: [
      ...['Hand', 'Sword', 'Ease'].flatMap((how): Cell[] => [
        ...[0, 0.7, 1.57, 3.14, -0.9].map((turn): Cell => ({ who, clip: `Watch_${how}`, at: 0, turn })),
        ...[2.9, 6.6].map((at): Cell => ({ who, clip: `Watch_${how}`, at, turn: 0.35 })), { who, clip: `Salute_${how}`, at: 1.3, turn: 0.35 },
      ]),
      ...[1.57, 0.3, 2.7].flatMap((turn) => Array.from({ length: 8 }, (_, i): Cell => ({ who, clip: 'March', share: i / 8, turn }))),
    ],
  }),
  round: (who) => ({
    cols: 6, w: 400, h: 640,
    cells: [
      ...TURNS.map((turn): Cell => ({ who, ...still(who), turn })),
      ...TURNS.map((turn): Cell => ({ who, ...still(who), turn, look: [0.86, 0.72] })),
      ...[0, 0.7, 1.57].map((turn): Cell => ({ who, ...still(who), turn, look: [0.55, 0.9] })), ...[0, 0.9, 2.6].map((turn): Cell => ({ who, ...still(who), turn, look: [0.17, 0.85] })),
    ],
  }),
};
/** #277: eye to eye, large: what the sheet holds. */
const FACE: Cell['look'] = [0.9, 0.42];
sheets.close = (who) => ({
  cols: 3, w: 720, h: 720,
  cells: [[0.25, FACE], [1.2, FACE], [0.25, [0.68, 0.75]], [3.14, [0.7, 0.75]], [0.4, [0.35, 0.8]], [0.4, [0.08, 0.45]]].map(([turn, look]): Cell => ({ who, turn: turn as number, look: look as Cell['look'], up: 0.05 })),
});
const line = (all: string[]): { cells: Cell[]; cols: number; w: number; h: number } => ({
  cols: all.length, w: 400, h: 640,
  cells: [0.3, 2.8].flatMap((turn) => all.map((who, i): Cell => ({ who, turn, ...(who.startsWith('ranked') ? { clip: ['Watch_Hand', 'Watch_Sword', 'Watch_Ease'][i % 3], at: 0 } : {}) }))),
});
/** #277: everybody asked for in one picture: head and chest, then the whole body, in rows of `cols / 2`. */
const crew = (all: string[], cols = 10): { cells: Cell[]; cols: number; w: number; h: number } => ({
  cols, w: 320, h: 420,
  cells: all.flatMap((who): Cell[] => [{ who, turn: 0.3, look: [0.86, 0.62], up: 0.05 }, { who, turn: 0.3 }]),
});
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
page.on('pageerror', (e) => console.log('error', e.message));
page.on('console', (m) => { if (/warn|error/.test(m.type()) && !/403/.test(m.text())) console.log(m.text().slice(0, 300)); });
await page.goto(`${process.env.LOOK_URL ?? 'http://127.0.0.1:5203'}/folk-lab.html`);
await page.waitForFunction('window.__folk?.ready', null, { timeout: 60000 });
const jobs = what === 'crew' ? [['all', crew(list.split(','))] as const] : what === 'line' ? [['all', line(list.split(','))] as const] : list.split(',').map((who) => [who, sheets[what](who)] as const);
for (const [who, { cells, cols, w, h }] of jobs) {
  const triangles = await page.evaluate(`window.__folk.sheet(${JSON.stringify(cells)}, ${cols}, ${w}, ${h})`);
  const data = await page.evaluate("document.querySelector('canvas').toDataURL('image/png')") as string;
  const file = `.shots/folk/${what}-${who.replace(':', '-')}${tag}.jpg`;
  await sharp(Buffer.from(data.split(',')[1], 'base64')).jpeg({ quality: what === 'close' ? 94 : 88 }).toFile(file);
  console.log(file, JSON.stringify(triangles));
}
await closeBrowser(browser);
process.exit(0);
