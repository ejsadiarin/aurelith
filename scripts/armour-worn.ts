/**
 * #295: a suit of armour on a hero: standing from four sides, without the helmet, then running with each weapon drawn.
 *   LOOK_URL=<dev server> HERO=elian|seraphine SUIT=plume npx tsx scripts/armour-worn.ts <tag>  → .shots/armour/worn-<tag>.jpg
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const tag = process.argv[2] ?? 'now';
const { HERO = 'elian', SUIT = 'plume', LOOK_URL = 'http://127.0.0.1:5203', WEAPONS = 'longsword,katana' } = process.env;
mkdirSync('.shots/armour', { recursive: true });
const [W, H] = [420, 560];
const key = (down: boolean): string => `window.dispatchEvent(new KeyboardEvent('key${down ? 'down' : 'up'}', { code: 'KeyD', key: 'd', bubbles: true }))`;
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = captureErrors(page);
await openGame(page, LOOK_URL, `play=1&training=1&seed=1&debug=1&mute=1&quality=high&hero=${HERO}&weapon=katana`);
await waitForPlaying(page, { timeout: 90_000 });
await debug(page, "(async () => { __a.training.clear(); __a.pause(); })()");
await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #game-root canvas { visibility: visible !important; }' });
if (!(await debug(page, `__a.mood.armour('${SUIT}')`))) throw new Error(`no suit "${SUIT}"`);
const tiles: sharp.OverlayOptions[] = [];
let n = 0;
async function shot(x: number, y: number, z: number, aim = 0.95, step = 2): Promise<void> {
  await debug(page, `(async () => { await __a.step(${step}, { render: false }); const p = __a.state().player.pos; __a.camera({ x: p.x + ${x}, y: p.y + ${y}, z: p.z + ${z} }, { x: p.x, y: p.y + ${aim}, z: p.z }); await __a.step(1); })()`);
  tiles.push({ input: await page.screenshot({ type: 'jpeg', quality: 92 }), left: (n % 6) * W, top: Math.floor(n / 6) * H });
  n++;
}
const turn = Number(process.env.TURN ?? Math.PI);
const round = (a: number, r: number): [number, number] => [Math.sin(a + turn) * r, Math.cos(a + turn) * r];
await debug(page, "(async () => { __a.teleport(-8, 24); __a.stance.force('rest', true); await __a.step(60, { render: false }); })()");
for (const a of [0, 0.7, Math.PI / 2, Math.PI]) { const [x, z] = round(a, 3); await shot(x, 1.2, z); }
await debug(page, `__a.mood.armour('${SUIT}', false)`);
{ const [x, z] = round(0.35, 1.25); await shot(x, 1.65, z, 1.55); const [p, q] = round(2.6, 1.6); await shot(p, 1.75, q, 1.5); }
await debug(page, `__a.mood.armour('${SUIT}')`);
for (const family of WEAPONS.split(',')) {
  await debug(page, `(async () => { __a.clearCamera(); __a.builds.wield('${family}'); __a.teleport(-8, 24); __a.stance.force('ready', true); await __a.step(40, { render: false }); ${key(true)}; await __a.step(60, { render: false }); })()`);
  for (let i = 0; i < 6; i++) await shot(...(i < 3 ? ([0.3, 1.1, 2.9] as const) : i < 5 ? ([2.9, 1.1, 0.4] as const) : ([-2.9, 1.5, 0.5] as const)), 0.95, 6);
  await debug(page, `(async () => { ${key(false)}; await __a.step(30, { render: false }); })()`);
}
await sharp({ create: { width: 6 * W, height: Math.ceil(n / 6) * H, channels: 3, background: '#000' } }).composite(tiles).jpeg({ quality: 88 }).toFile(`.shots/armour/worn-${tag}.jpg`);
console.log(errors.filter((e) => !/403/.test(e)).slice(0, 5));
await closeBrowser(browser);
process.exit(0);
