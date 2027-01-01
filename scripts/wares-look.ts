/**
 * #291: Borin's shop from inside, by what he sells: npx tsx scripts/wares-look.ts [tag]   (SMOKE_URL: a server that is up · HOUR=12 · ONLY=door,wall)
 * → .shots/wares/<tag>-<name>.jpg. Eye and aim in the shop's own space (x right of the door seen from within, y up, z toward the street).
 */
import { mkdirSync } from 'node:fs';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';
import { smithy } from './lib/smithy';

type P = [number, number, number];
const VIEWS: ReadonlyArray<[name: string, eye: P, look: P]> = [
  ['door', [5.2, 2.0, -0.7], [5.0, 1.5, -6]],
  ['wall', [3.9, 2.1, -3.0], [3.7, 1.95, -6.4]],
  ['dragon', [5.2, 1.9, -3.1], [5.85, 1.5, -5.8]],
  ['harness', [4.3, 1.8, -2.7], [6.9, 1.35, -3.1]],
  ['shields', [5.2, 2.2, -2.7], [2.1, 1.9, -2.75]],
  ['counter', [3.5, 2.05, -3.5], [3.4, 1.3, -4.8]],
  ['forge', [-0.6, 2.0, -1.2], [1.8, 1.5, -2.9]],
  ['long', [5.0, 1.9, -3.2], [6.7, 1.5, -0.9]],
];
const tag = process.argv[2] ?? 'now';
const only = process.env.ONLY?.split(',');
mkdirSync('.shots/wares', { recursive: true });
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
const errors = captureErrors(page);
await openGame(page, process.env.SMOKE_URL ?? 'http://127.0.0.1:5203', 'play=1&sandbox=1&seed=5&debug=1&mute=1&quality=high');
await waitForPlaying(page, { timeout: 90_000 });
await debug(page, `(__a.mood.hour(${process.env.HOUR ?? 12}), __a.weather.set(0))`);
await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #game-root canvas { visibility: visible !important; }' });
const stand = smithy(4.9, 1.6, -1.6);
await debug(page, `__a.teleport(${stand[0]}, ${stand[2]}, ${stand[1]})`);
await page.waitForFunction("window.__aurelith.rooms()?.inside?.piece === 'cd-shop-smith'", null, { timeout: 40_000 }).catch(() => console.log('not inside', stand));
await page.waitForTimeout(3500);
const of = (p: P): string => { const [x, y, z] = smithy(...p); return `{ x: ${x}, y: ${y}, z: ${z} }`; };
for (const [name, eye, look] of VIEWS) {
  if (only && !only.includes(name)) continue;
  await debug(page, `__a.camera(${of(eye)}, ${of(look)})`);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `.shots/wares/${tag}-${name}.jpg`, type: 'jpeg', quality: 88 });
}
console.log(errors.length ? errors : 'no errors', await debug(page, '__a.perf()'));
await closeBrowser(browser);
process.exit(0);
