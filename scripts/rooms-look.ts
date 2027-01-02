/**
 * #296: the shops of Caldrath from the street, at their door and inside: npx tsx scripts/rooms-look.ts [tag]
 * (SMOKE_URL: a server that is up · HOUR=12 · ONLY=baker,tavern) → .shots/rooms/<tag>-<kind>-<view>.jpg, and one sheet of all.
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { HOUSES, roomData, toWorld, type Place } from '../src/world/kingdom/rooms';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

type P = [number, number, number];
/** Goods from close by, in the room's own space: eye, aim. */
const NEAR: Partial<Record<string, ReadonlyArray<[name: string, eye: P, aim: P]>>> = {
  tavern: [['table', [-1.35, 1.72, 2.5], [-2.4, 0.9, 1.35]], ['bar', [0.75, 1.75, 0.1], [1.9, 1.15, -1.5]], ['casks', [0.3, 1.95, -1.9], [0.9, 1.25, -4.0]], ['rug', [-2.3, 1.9, 0.9], [-4.0, 0.12, -0.3]]],
  cafe: [['near', [0.6, 1.9, -5.3], [1.5, 1.25, -6.6]], ['cups', [-0.3, 1.8, -5.75], [0.35, 1.45, -6.75]], ['shelf', [1.5, 2.05, -6.75], [1.45, 2.05, -7.9]], ['table', [3.95, 1.6, -5.75], [3.3, 1.08, -6.65]]],
  baker: [['near', [0.3, 1.95, -4.1], [0.5, 1.25, -5.6]]],
  tailor: [['near', [-3.0, 1.7, -3.2], [-4.6, 1.1, -3.5]], ['sleeve', [-3.5, 1.9, -2.9], [-4.6, 1.5, -3.45]], ['bolts', [-0.6, 1.9, -6.0], [-0.9, 1.7, -7.5]], ['rug', [1.3, 1.9, -3.9], [0.5, 0.34, -2.75]]],
  jeweller: [['near', [0.4, 1.95, -4.6], [0.5, 1.15, -5.5]]],
  flowers: [['near', [0.2, 1.9, -4.4], [0.9, 1.4, -5.8]], ['shelf', [-0.5, 1.95, -6.5], [-0.8, 1.75, -7.7]], ['pots', [-3.5, 1.75, -4.7], [-4.7, 1.3, -5.5]]],
  smith: [['near', [4.3, 1.9, -3.3], [6.74, 1.35, -2.35]], ['rack', [4.3, 1.6, 3.3], [3.1, 0.95, 1.2]], ['suit', [5.5, 1.6, 3.5], [6.85, 1.15, 1.15]], ['tools', [-5.2, 1.9, -2.2], [-6.8, 1.85, -2.15]], ['wall', [3.9, 2.1, -3.3], [3.7, 1.95, -6.4]], ['bench', [0.7, 1.95, -3.9], [0.9, 1.6, -5.9]]],
};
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
  // A counter, a table or a shelf from where a customer stands.
  for (const [name, eye, aim] of NEAR[house.kind] ?? []) views.push([name, () => (eye[2] > z1 ? go(eye[0] + 2, eye[2] + 2.5, 0.6) : go(x, z1 - 1, y0 + 1)), spot(...eye), spot(...aim)]);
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
