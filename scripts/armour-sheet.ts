/**
 * #295: a suit of armour as its reference sheet shows one: front, three quarters, side, back, in the game's own renderer (armour-lab.html).
 *   LOOK_URL=<a vite dev server> npx tsx scripts/armour-sheet.ts [tag]          → .shots/armour/<tag>.png, 1774 × 887
 *   SUIT=/.cache/armour/grey PICTURES=png …   a suit that is not packed yet
 *   TOP=60 …        rows above the head (a plume), which REF has as well
 *   REF=<sheet.png> …   also <tag>-pair.jpg (the sheet above, ours below), <tag>-near.jpg (helmet, shoulder and breast) and
 *                       <tag>-outline.png (red: only the sheet, blue: only ours), with the share of the outline that is off
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import type { Pane } from '../src/debug/armourLab';
import { closeBrowser, launchChromium } from './lib/harness';

const tag = process.argv[2] ?? 'grey';
const { REF, SUIT = '/assets/models/armour/grey', PICTURES = 'webp', LOOK_URL = 'http://127.0.0.1:5221' } = process.env;
const OUT = '.shots/armour';
mkdirSync(OUT, { recursive: true });
/** Rows the sheet has above the first armour's: room for a plume. */
const TOP = Number(process.env.TOP ?? 0);
const [W, H] = [1774, 887 + TOP];
/** Where the sheet's four figures stand, and the columns between them. */
const AXES: ReadonlyArray<[turn: number, axis: number]> = [[0, 265], [-0.64, 683], [-Math.PI / 2, 1096], [Math.PI, 1512]];
const CUTS = [0, 480, 900, 1290, W];
const sheet: Pane[] = AXES.map(([turn, axis], i) => ({ turn, axis, from: [CUTS[i], -TOP, CUTS[i + 1] - CUTS[i], H], box: [CUTS[i], 0, CUTS[i + 1] - CUTS[i], H] }));
/** Windows of the sheet to look at near, three times as large. */
const NEAR: ReadonlyArray<[view: number, x: number, y: number]> = [[0, 165, 18], [1, 590, 18], [2, 1000, 18], [0, 165, 318], [2, 1000, 318], [3, 1412, 18], [0, 265, 595], [2, 985, 595], [1, 590, 318], [0, 265, 245], [3, 1330, 240], [1, 540, 595]];
const [NW, NH, K] = [196, 236, 3];
const near: Pane[] = NEAR.map(([v, x, y], i) => ({ turn: AXES[v][0], axis: AXES[v][1], from: [x, y, NW, NH], box: [(i % 3) * NW * K, Math.floor(i / 3) * NH * K, NW * K, NH * K] }));

const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
page.on('pageerror', (e) => console.log('error', e.message));
page.on('console', (m) => { if (/warn|error/.test(m.type()) && !/403|404/.test(m.text())) console.log(m.text().slice(0, 900)); });
async function shoot(panes: Pane[], w: number, h: number, plain = false): Promise<Buffer> {
  await page.goto(`${LOOK_URL}/armour-lab.html?suit=${SUIT}&pictures=${PICTURES}${plain ? '&plain' : ''}`);
  await page.waitForFunction('window.__armour?.ready', null, { timeout: 60_000 });
  console.log('triangles', await page.evaluate(`window.__armour.draw(${JSON.stringify(panes)}, ${w}, ${h})`));
  return Buffer.from((await page.evaluate("document.querySelector('canvas').toDataURL('image/png')") as string).split(',')[1], 'base64');
}
const whole = await shoot(sheet, W, H);
await sharp(whole).toFile(`${OUT}/${tag}.png`);
if (REF) {
  await sharp({ create: { width: W, height: H * 2, channels: 3, background: '#fff' } }).composite([{ input: REF, left: 0, top: 0 }, { input: whole, left: 0, top: H }]).jpeg({ quality: 90 }).toFile(`${OUT}/${tag}-pair.jpg`);
  const ours = await shoot(near, NW * K * 3, NH * K * 4);
  const cells = await Promise.all(NEAR.map(([, x, y]) => sharp(REF).extract({ left: x, top: y + TOP, width: NW, height: NH }).resize(NW * K, NH * K, { kernel: 'lanczos3' }).toBuffer()));
  const mine = await Promise.all(near.map(({ box: [left, top, width, height] }) => sharp(ours).extract({ left, top, width, height }).toBuffer()));
  for (const [name, pick] of [['near', [0, 1, 2]], ['near-low', [3, 4, 5]], ['near-legs', [6, 7, 11]], ['near-arms', [8, 9, 10]]] as const) {
    await sharp({ create: { width: NW * K * 3, height: NH * K * 2, channels: 3, background: '#fff' } })
      .composite(pick.flatMap((i, c) => [{ input: cells[i], left: c * NW * K, top: 0 }, { input: mine[i], left: c * NW * K, top: NH * K }])).jpeg({ quality: 90 }).toFile(`${OUT}/${tag}-${name}.jpg`);
  }
  const mask = await shoot(sheet, W, H, true);
  const a = await sharp(REF).removeAlpha().raw().toBuffer();
  const b = await sharp(mask).removeAlpha().raw().toBuffer();
  const out = Buffer.alloc(W * H * 3);
  const off = [0, 0, 0, 0];
  const all = [0, 0, 0, 0];
  for (let i = 0; i < W * H; i++) {
    const [r, g, bl] = [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]];
    const y = Math.floor(i / W) - TOP;
    // The sheet's ground is a light lilac; its figure is greyer or darker.
    const theirs = y < 832 && !(bl - r > 12 && r > 145);
    const own = !(b[i * 3] > 200 && b[i * 3 + 1] < 60 && b[i * 3 + 2] > 200);
    const v = CUTS.findIndex((c, k) => i % W >= c && i % W < CUTS[k + 1]);
    if (theirs || own) all[v]++;
    if (theirs !== own) off[v]++;
    out.set(theirs && own ? [200, 200, 200] : theirs ? [230, 40, 40] : own ? [40, 70, 230] : [255, 255, 255], i * 3);
  }
  await sharp(out, { raw: { width: W, height: H, channels: 3 } }).png().toFile(`${OUT}/${tag}-outline.png`);
  console.log('outline off:', off.map((n, i) => `${((100 * n) / all[i]).toFixed(1)} %`).join('  '), '(front, three quarters, side, back)');
}
await closeBrowser(browser);
process.exit(0);
