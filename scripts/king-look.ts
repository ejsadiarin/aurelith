/**
 * King Darius in his scenes (#276): npx tsx scripts/king-look.ts → .shots/king/look-*.jpg
 * SMOKE_URL= a server that runs · ONLY=hall,lounge,grave,dragon,city · HOUR=11
 * With a dev server as SMOKE_URL, TUNE='K.LOUNGE.yaw = 0.4' changes the poses' numbers before the pictures (K: the module KingBody).
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { THRONE_UP } from '../src/world/kingdom/hall';
import { KINGDOM, onAxis } from '../src/world/kingdom/plan';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

type P = [number, number, number];
type Place = 'throne' | 'dragon' | 'city';
const [cx, cz] = onAxis(0);
const [ax, az] = onAxis(1).map((v, i) => v - [cx, cz][i]);
const FLOOR = KINGDOM.capital.hillLevel + 0.16;
/** The castle's space (x to the side, y over the hall's floor, z out of the gate) in the world. */
const castle = ([x, y, z]: P): P => [cx + ax * z + az * x, FLOOR + y, cz + az * z - ax * x];

/** Pictures: [name, place, grave, hero stands at, eye, look]. By the dragon and in the city eye and look are metres from him, in the castle's axes. */
const SHOTS: Array<[string, Place, boolean, P, P, P]> = [
  ['hall-door', 'throne', false, [0, 0, 0], [2.5, 3.0, 24], [0, 6.5, 0]],
  ['hall-mid', 'throne', false, [0, 0, 9], [-6, 2.4, 13], [1.5, 5, 0]],
  ['hall-side', 'throne', false, [0, 0, 9], [-3, 3.2, 8], [14, 7, 3]],
  ['hall-back', 'throne', false, [0, 0, 9], [5, 3, -3], [-3, 7, 22]],
  ['hall-up', 'throne', false, [0, 0, 9], [0, 3, 14], [0, 30, 2]],
  ['lounge-front', 'throne', false, [0, 0, 9], [0.3, 2.3, 4.6], [0.1, 1.9, 0]],
  ['lounge-left', 'throne', false, [0, 0, 9], [3.4, 2.5, 2.2], [0.1, 1.9, 0]],
  ['lounge-right', 'throne', false, [0, 0, 9], [-3.2, 2.5, 2.2], [0.1, 1.9, 0]],
  ['lounge-near', 'throne', false, [0, 0, 4], [0.2, 2.45, 2.1], [0.1, 2.35, 0]],
  ['advisor-both', 'throne', false, [0, 0, 9], [-1.0, 2.3, 4.4], [-0.75, 1.85, 0]],
  ['advisor-near', 'throne', false, [0, 0, 9], [-1.4, 2.55, 2.0], [-1.95, 2.35, 0.35]],
  ['advisor-left', 'throne', false, [0, 0, 9], [-4.2, 2.4, 2.0], [-1.4, 1.95, 0.2]],
  ['lounge-over', 'throne', false, [0, 0, 9], [0.6, 4.0, 2.2], [0.05, 1.8, 0]],
  ['lounge-close', 'throne', false, [0, 0, 9], [-0.5, 2.9, 1.5], [-0.25, 1.85, 0]],
  ['advisor-face', 'throne', false, [0, 0, 9], [-1.62, 2.68, 1.35], [-1.95, 2.58, 0.35]],
  ['arm-front', 'throne', false, [0, 0, 9], [-0.2, 1.9, 2.3], [-0.2, 1.6, 0.4]],
  ['arm-side', 'throne', false, [0, 0, 9], [-1.5, 2.2, 1.7], [-0.2, 1.65, 0.4]],
  ['arm-right', 'throne', false, [0, 0, 9], [1.1, 1.9, 1.8], [-0.2, 1.6, 0.4]],
  ['head-front', 'throne', false, [0, 0, 9], [-0.75, 2.15, 1.75], [-0.7, 2.0, 0.2]],
  ['head-left', 'throne', false, [0, 0, 9], [-2.4, 2.3, 1.4], [-0.6, 1.95, 0.2]],
  ['grave-front', 'throne', true, [0, 0, 9], [0, 2.1, 4.6], [0, 1.95, 0]],
  ['grave-left', 'throne', true, [0, 0, 9], [3.4, 2.5, 2.4], [0, 1.9, 0]],
  ['grave-near', 'throne', true, [0, 0, 4], [0.1, 2.2, 2.0], [0, 2.3, 0]],
  ['grave-hall', 'throne', true, [0, 0, 11], [1.5, 2.2, 9.5], [0, 2.6, 0]],
  ['dragon-wide', 'dragon', false, [6, 0, 0], [2.6, 1.9, 6.4], [0.5, 1.7, -1]],
  ['dragon-near', 'dragon', false, [6, 0, 0], [-0.4, 1.7, 2.7], [0.35, 1.45, 0]],
  ['dragon-side', 'dragon', false, [6, 0, 0], [-1.4, 1.8, 2.0], [0.35, 1.5, -0.1]],
  ['dragon-face', 'dragon', true, [6, 0, 0], [1.6, 1.6, 1.5], [0, 1.6, 0]],
  ['city-front', 'city', false, [0, 0, 5], [0.5, 1.6, 3.6], [0, 1.15, 0]],
  ['city-near', 'city', false, [0, 0, 5], [0.7, 1.75, 1.5], [0, 1.68, 0]],
  ['city-back', 'city', false, [0, 0, 5], [-1.6, 1.7, -3.2], [0, 1.1, 0]],
  ['city-wide', 'city', false, [0, 0, 5], [-4.5, 2.4, 8], [0, 1.6, 0]],
  ['crown', 'city', false, [0, 0, 9], [0.4, 2.4, 2.6], [-0.2, 1.5, 0]],
];

const own = process.env.SMOKE_URL ? null : await startPreview(4347);
const browser = await launchChromium(false);
try {
  mkdirSync('.shots/king', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  await openGame(page, process.env.SMOKE_URL ?? own!.url, 'play=1&sandbox=1&seed=5&debug=1&mute=1&quality=high');
  await waitForPlaying(page, { timeout: 180_000 });
  await page.addStyleTag({ content: 'body > *:not(#game-root), #game-root > *:not(canvas) { visibility: hidden !important; }' });
  const tp = (p: P): Promise<unknown> => debug(page, `__a.teleport(${p[0]}, ${p[2]}, ${p[1]})`);
  await debug(page, `__a.mood.hour(${Number(process.env.HOUR ?? 11)})`);
  await tp(castle([0, 0.5, 9]));
  for (let i = 0; i < 80 && !(await debug(page, '__a.king()')); i++) await page.waitForTimeout(500);
  if (!(await debug(page, '__a.king()'))) throw new Error('the king did not come');
  if (process.env.TUNE) await page.evaluate(`import('/src/world/kingdom/KingBody.ts').then((K) => { ${process.env.TUNE} })`);
  const only = process.env.ONLY?.split(',');
  let last = '';
  for (const [name, place, grave, stand, eye, look] of SHOTS) {
    if (only && !only.some((o) => name.includes(o))) continue;
    const thing = name === 'crown';
    if (last !== place + thing) {
      if (place === 'dragon') await debug(page, "__a.dragon('rest')");
      if (last === '' || place !== 'city') await tp(castle([0, 0.5, 9]));
      await debug(page, `__a.king({ place: '${place}' })`);
      if (place === 'city' && !thing) await tp(onAxis(348, 9).reduce((p, v, i) => ((p[i * 2] = v), p), [0, KINGDOM.capital.level + 1, 0] as P));
      await page.waitForTimeout(place === 'dragon' ? 5200 : 1500);
      last = place + thing;
    }
    await debug(page, `__a.king({ grave: ${grave} })`);
    const { at } = await debug<{ at: P }>(page, '__a.king()');
    // Near the throne the heights count from its dais.
    const up = name.startsWith('hall-') ? 0 : THRONE_UP;
    const from = (p: P): P => (place === 'throne' || thing ? castle([p[0], p[1] + up, p[2]]) : [at[0] + ax * p[2] + az * p[0], at[1] + p[1], at[2] + az * p[2] - ax * p[0]]);
    if (place === 'throne' || thing) await tp(castle([stand[0], 0.5, stand[2]]));
    const [e, l] = [from(eye), from(look)];
    await debug(page, `__a.camera({x:${e[0]},y:${e[1]},z:${e[2]}},{x:${l[0]},y:${l[1]},z:${l[2]}})`);
    await page.waitForTimeout(1900);
    await sharp(await page.screenshot({ type: 'png' })).jpeg({ quality: 88 }).toFile(`.shots/king/look-${name}.jpg`);
    console.log(name, JSON.stringify(await debug(page, '__a.king()')));
  }
  if (errors.length) console.log('ERRORS', errors.slice(0, 5));
} finally {
  await closeBrowser(browser);
  own?.stop();
}
