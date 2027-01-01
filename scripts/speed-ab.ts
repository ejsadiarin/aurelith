/**
 * Two builds against each other, in the same minute on the same card: npx tsx scripts/speed-ab.ts
 * (A=<url of the live game> · B=<url of this build> · VIEWS=market,smith,baker-in · ROUNDS=6) → median ms a frame for each view, and B against A.
 * One page draws at a time: the other's requestAnimationFrame is held. Nothing else may use the card meanwhile.
 */
import type { Page } from 'playwright';
import { HOUSES, roomData, toWorld, type Place, type RoomKind } from '../src/world/kingdom/rooms';
import { closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const urls = [process.env.A ?? 'http://100.117.44.99:4180', process.env.B ?? 'http://127.0.0.1:4173'];
const rounds = Number(process.env.ROUNDS ?? 6);
const wanted = (process.env.VIEWS ?? 'market,smith,tailor-in').split(',');

const HOLD = `{
  const ask = window.requestAnimationFrame.bind(window);
  let kept = [], held = false;
  const frames = [];
  window.requestAnimationFrame = (f) => held ? (kept.push(f), 0) : ask(f);
  const mark = (t) => { frames.push(performance.now()); if (!held) ask(mark); };
  window.__hold = () => { held = true; };
  window.__go = () => { if (!held) return; held = false; const k = kept; kept = []; for (const f of k) ask(f); };
  window.__time = (ms) => new Promise((done) => { frames.length = 0; ask(mark); setTimeout(() => { const d = frames.slice(1).map((t, i) => t - frames[i]); held = true; done(d); }, ms); });
}`;

const browser = await launchChromium();
const pages: Page[] = await Promise.all(urls.map(async (url) => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.addInitScript(HOLD);
  await openGame(page, url, 'play=1&sandbox=1&seed=5&debug=1&mute=1&quality=high');
  await waitForPlaying(page, { timeout: 90_000 });
  await debug(page, '(__a.mood.hour(12), __a.weather.set(0))');
  await page.evaluate('window.__hold()');
  return page;
}));

await pages[0].evaluate('window.__go()');
const places = await debug<Place[]>(pages[0], '__a.rooms().places');
await pages[0].evaluate('window.__hold()');
/** Where the hero stands, the eye and what it looks at. */
function view(name: string): { at: number[]; eye: number[]; aim: number[] } {
  const [kind, inside] = (name === 'market' ? 'smith' : name).split('-') as [RoomKind, string?];
  const [piece, house] = Object.entries(HOUSES).find(([, h]) => h.kind === kind)!;
  const p = { ...places.find((q) => q.piece === piece)!, house } as Parameters<typeof toWorld>[0] & { y: number };
  const spot = (x: number, y: number, z: number): number[] => { const [wx, wz] = toWorld(p, x, z); return [wx, p.y + y, wz]; };
  const { x, z } = house.way;
  if (inside) {
    const [x0, y0, z0, x1, , z1] = roomData(kind).box;
    return { at: spot(x + 1, y0 + 1, z1 - 1), eye: spot(x - 0.3, y0 + 1.75, z1 - 1.1), aim: spot((x0 + x1) / 2, y0 + 1, z0 + 1) };
  }
  // The square is seen from the smith's door outward.
  if (name === 'market') return { at: spot(x + 1, 0.6, z + 3), eye: spot(x, 2.4, z + 2), aim: spot(x - 2, 2, z + 30) };
  return { at: spot(x + 4.5, 0.6, z + 7), eye: spot(x + 1.5, 2.3, z + 6.5), aim: spot(x - 0.3, 1.9, z) };
}

const median = (v: number[]): number => [...v].sort((a, b) => a - b)[v.length >> 1];
for (const name of wanted) {
  const { at, eye, aim } = view(name);
  const v = ([x, y, z]: number[]): string => `{ x: ${x}, y: ${y}, z: ${z} }`;
  const got: number[][] = [[], []];
  for (const page of pages) {
    await page.evaluate('window.__go()');
    await debug(page, `(__a.teleport(${at[0]}, ${at[2]}, ${at[1]}), __a.camera(${v(eye)}, ${v(aim)}))`);
    await page.waitForTimeout(3500);
    await page.evaluate('window.__hold()');
  }
  for (let r = 0; r < rounds; r++) {
    for (const i of r % 2 ? [1, 0] : [0, 1]) {
      await pages[i].evaluate('window.__go()');
      await pages[i].waitForTimeout(150);
      got[i].push(median(await pages[i].evaluate<number[]>('window.__time(900)')));
    }
  }
  const [a, b] = got.map(median);
  console.log(`${name.padEnd(10)} A ${a.toFixed(2)} ms  B ${b.toFixed(2)} ms  ${(100 * (b / a - 1)).toFixed(1)} %   A ${got[0].map((n) => n.toFixed(1)).join(' ')} | B ${got[1].map((n) => n.toFixed(1)).join(' ')}`);
}
await closeBrowser(browser);
process.exit(0);
