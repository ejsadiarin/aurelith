/**
 * #296: the shops of Caldrath from the street, at their door and inside: npx tsx scripts/rooms-look.ts [tag]
 * (SMOKE_URL: a server that is up · HOUR=12 · ONLY=baker,tavern) → .shots/rooms/<tag>-<kind>-<view>.jpg, and one sheet of all.
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { HOUSES, roomData, toWorld, type Place } from '../src/world/kingdom/rooms';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const tag = process.argv[2] ?? 'now';
const only = process.env.ONLY?.split(',');
mkdirSync('.shots/rooms', { recursive: true });
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
const errors = captureErrors(page);
await openGame(page, process.env.SMOKE_URL ?? 'http://127.0.0.1:5203', 'play=1&sandbox=1&seed=5&debug=1&mute=1&quality=high');
await waitForPlaying(page, { timeout: 90_000 });
await debug(page, `(__a.mood.hour(${process.env.HOUR ?? 12}), __a.weather.set(0))`);
await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #game-root canvas { visibility: visible !important; }' });
const places = await debug<Place[]>(page, '__a.rooms().places');
const files: string[] = [];
let first = true;
for (const [piece, house] of Object.entries(HOUSES)) {
  if (only && !only.includes(house.kind)) continue;
  const p = { ...places.find((q) => q.piece === piece)!, house };
  const [x0, y0, z0, x1, , z1] = roomData(house.kind).box;
  const spot = (x: number, y: number, z: number): string => { const [wx, wz] = toWorld(p, x, z); return `{ x: ${wx}, y: ${p.y + y}, z: ${wz} }`; };
  const go = async (x: number, z: number, y: number): Promise<void> => { const [wx, wz] = toWorld(p, x, z); await debug(page, `__a.teleport(${wx}, ${wz}, ${p.y + y})`); };
  const { x, z } = house.way;
  const mid = (z0 + z1) / 2;
  const views: Array<[string, () => Promise<void>, string, string]> = [
    ['street', () => go(x + 4.5, z + 7, 0.6), spot(x + 1.5, 2.3, z + 6.5), spot(x - 0.3, 1.9, z)],
    ['door', () => go(x + 4.5, z + 7, 0.6), spot(x + 0.6, 1.75, z + 2.1), spot(x, 1.5, z)],
    ['in', () => go(x + 1, z1 - 1, y0 + 1), spot(x - 0.3, y0 + 1.75, z1 - 1.1), spot((x0 + x1) / 2, y0 + 1, z0 + 1)],
    ['left', () => go(x, z1 - 1.3, y0 + 1), spot(Math.min(x1 - 1, x + 3), y0 + 2, z1 - 0.9), spot(x0, y0 + 0.9, mid)],
  ];
  // A counter or a shelf from where a customer stands.
  const near: Partial<Record<string, [number[], number[]]>> = { baker: [[0.3, 1.95, -4.1], [0.5, 1.25, -5.6]], cafe: [[0.6, 1.9, -5.3], [1.5, 1.25, -6.6]], tailor: [[-3.0, 1.7, -3.2], [-4.6, 1.1, -3.5]], jeweller: [[0.4, 1.95, -4.6], [0.5, 1.15, -5.5]], flowers: [[0.2, 1.9, -4.4], [0.9, 1.4, -5.8]], smith: [[4.3, 1.9, -3.3], [6.74, 1.35, -2.35]] };
  const close = near[house.kind];
  if (close) views.push(['near', () => go(x, z1 - 1, y0 + 1), spot(...(close[0] as [number, number, number])), spot(...(close[1] as [number, number, number]))]);
  for (const [name, set, eye, aim] of views) {
    if (process.env.VIEW && !process.env.VIEW.split(',').includes(name)) continue;
    await set();
    await debug(page, `__a.camera(${eye}, ${aim})`);
    await page.waitForTimeout(first ? 9000 : name === 'street' || name === 'in' ? 1300 : 400);
    first = false;
    const path = `.shots/rooms/${tag}-${house.kind}-${name}.jpg`;
    await page.screenshot({ path, type: 'jpeg', quality: 88 });
    files.push(path);
  }
}
const [w, h] = [640, 380];
const tiles = await Promise.all(files.map(async (f, i) => ({ input: await sharp(f).resize(w, h).toBuffer(), left: (i % 4) * w, top: Math.floor(i / 4) * h })));
await sharp({ create: { width: 4 * w, height: Math.ceil(files.length / 4) * h, channels: 3, background: '#111' } }).composite(tiles).jpeg({ quality: 86 }).toFile(`.shots/rooms/${tag}-sheet.jpg`);
console.log(errors.filter((e) => !/403/.test(e)));
await closeBrowser(browser);
process.exit(0);
