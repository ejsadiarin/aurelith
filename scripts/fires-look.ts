/**
 * #282: the living flames, near: hall, Oath Wall, forge, tavern, café, lighthouse, each at two moments and from a side.
 *   SMOKE_URL=<a server that is up> HOUR=12 ONLY=royal,oath npx tsx scripts/fires-look.ts <tag>   → .shots/fires/<tag>.jpg
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { kingdomPlan, KINGDOM } from '../src/world/kingdom/plan';
import { closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const tag = process.argv[2] ?? 'now';
const { SMOKE_URL = 'http://127.0.0.1:5203', HOUR = '12', ONLY } = process.env;
mkdirSync('.shots/fires', { recursive: true });
const { city } = kingdomPlan(() => KINGDOM.capital.level, 'built');
const [W, H] = [520, 520];
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/403/.test(m.text())) errors.push(m.text().slice(0, 600)); });
await openGame(page, SMOKE_URL, 'play=1&sandbox=1&seed=5&debug=1&mute=1&quality=high');
await waitForPlaying(page, { timeout: 90_000 });
await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #game-root canvas { visibility: visible !important; }' });
await debug(page, `__a.mood.hour(${HOUR})`);
type Group = { name: string; shown: boolean; flames: { at: [number, number, number]; w: number; h: number }[] };
const groups = (): Promise<Group[]> => debug(page, '__a.fires()');
await debug(page, `__a.teleport(${KINGDOM.capital.x + 30}, ${KINGDOM.capital.z})`);
await page.waitForFunction(() => (window as unknown as { __aurelith: { fires(): { name: string }[] } }).__aurelith.fires().some((g) => /^room/.test(g.name)), undefined, { timeout: 60_000 });
const list = (await groups()).filter((g) => g.flames.length);
console.log(list.map((g) => `${g.name} ${g.flames.length}, tallest ${g.flames[0].h.toFixed(2)} m, lowest ${g.flames[g.flames.length - 1].h.toFixed(2)} m`).join('\n'));
const tiles: Buffer[] = [];
for (const { name } of list.filter((g) => (ONLY || !/cafe|jewel|baker/.test(g.name)) && (!ONLY || ONLY.split(',').some((o) => g.name.includes(o))))) {
  const piece = /^room-fires-(\w+)/.exec(name)?.[1];
  if (piece) {
    const s = city.find((c) => c.name === (piece === 'tavern' ? 'cd-tavern' : `cd-shop-${piece}`))!;
    await debug(page, `__a.teleport(${s.x}, ${s.z}, ${s.y + 1.5})`);
  } else {
    const [x, , z] = list.find((g) => g.name === name)!.flames[0].at;
    await debug(page, `__a.teleport(${x + 6}, ${z + 6})`);
  }
  await page.waitForTimeout(2200);
  const { at: [x, y, z], h } = (await groups()).find((g) => g.name === name)!.flames[0];
  const me = await debug<{ x: number; z: number }>(page, '__a.state().player.pos');
  const a = Math.atan2(me.x - x, me.z - z);
  for (const [turn, far] of [[0.2, 2.4], [0.2, 2.4], [-0.5, 5]] as const) {
    const r = Math.max(h, 0.5) * far;
    await debug(page, `(() => { __a.camera({ x: ${x + Math.sin(a + turn) * r}, y: ${y + h * 0.9}, z: ${z + Math.cos(a + turn) * r} }, { x: ${x}, y: ${y + h * 0.45}, z: ${z} }); })()`);
    await page.waitForTimeout(350);
    tiles.push(await page.screenshot({ type: 'jpeg', quality: 92 }));
  }
  await debug(page, '__a.clearCamera()');
}
await sharp({ create: { width: 6 * W, height: Math.ceil(tiles.length / 6) * H, channels: 3, background: '#000' } }).composite(tiles.map((input, i) => ({ input, left: (i % 6) * W, top: Math.floor(i / 6) * H }))).jpeg({ quality: 88 }).toFile(`.shots/fires/${tag}.jpg`);
console.log(errors.length ? errors.slice(0, 3) : 'no errors');
await closeBrowser(browser);
process.exit(0);
