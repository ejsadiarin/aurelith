/**
 * Borin at his forge (#285), from all sides: npx tsx scripts/smith-look.ts   (SMOKE_URL: a server that is up · HOUR=22 · ONLY=face,strike)
 * → .shots/smith/<name>.jpg. Eye and aim count from his feet: x his left, y up, z ahead of him.
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { smithy } from './lib/smithy';

type P = [number, number, number];
/** name, what he does, how long into it (s), eye, aim. */
const SHOTS: ReadonlyArray<[name: string, act: string, wait: number, eye: P, look: P]> = [
  ['place', 'strike', 0.4, [1.2, 1.5, 6.4], [0.3, 0.6, 0]],
  ['strike-front', 'strike', 0.75, [0.2, 1.2, 2.7], [0, 0.75, 0]],
  ['strike-up', 'strike', 1.6, [1.7, 1.2, 2.2], [0, 0.75, 0]],
  ['strike-left', 'strike', 0.75, [2.7, 1.0, 0.5], [0, 0.7, 0.2]],
  ['strike-right', 'strike', 1.6, [-2.4, 1.1, 1.1], [0, 0.7, 0.1]],
  ['strike-back', 'strike', 0.75, [0.7, 1.5, -2.2], [0, 0.7, 0]],
  ['wipe', 'wipe', 1.4, [0.7, 1.2, 2.3], [0, 0.8, 0]],
  ['quench', 'quench', 2.0, [-0.6, 1.3, 2.7], [-0.2, 0.6, 0]],
  ['heat', 'heat', 2.5, [1.9, 1.2, -1.7], [0, 0.7, 0]],
  ['rest-front', 'rest', 2.0, [0.4, 1.0, 2.5], [0, 0.55, 0]],
  ['rest-side', 'rest', 4.6, [1.9, 1.0, 1.3], [0, 0.55, 0]],
  ['face', 'wipe', 5.0, [0.12, 1.2, 1.15], [0, 1.1, 0]],
  ['face-34', 'wipe', 5.0, [0.8, 1.2, 0.85], [0, 1.1, 0]],
  ['face-side', 'wipe', 5.0, [1.15, 1.15, 0.05], [0, 1.08, 0]],
];
const own = process.env.SMOKE_URL ? null : await startPreview(4351);
const browser = await launchChromium(false);
try {
  mkdirSync('.shots/smith', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  await openGame(page, process.env.SMOKE_URL ?? own!.url, 'play=1&sandbox=1&seed=5&debug=1&mute=1&quality=high');
  await waitForPlaying(page, { timeout: 90_000 });
  await page.addStyleTag({ content: 'body > *:not(#game-root), #game-root > *:not(canvas) { visibility: hidden !important; }' });
  const hour = Number(process.env.HOUR ?? 11);
  await debug(page, `__a.mood.hour(${hour})`);
  const [hx, hy, hz] = smithy(4.5, 0.4, 6);
  await debug(page, `__a.teleport(${hx}, ${hz}, ${hy})`);
  for (let i = 0; i < 60 && !(await debug(page, '__a.smith()')); i++) await page.waitForTimeout(500);
  if (!(await debug(page, '__a.smith()'))) throw new Error('the smith did not come');
  const only = process.env.ONLY?.split(',');
  for (const [name, act, wait, eye, look] of SHOTS) {
    if (only && !only.some((o) => name.includes(o))) continue;
    await debug(page, `__a.smith('${act}')`);
    // A blow is over quickly: the moment is stepped to.
    await debug(page, `(async () => { __a.pause(true); await __a.step(${Math.round((wait + (act === 'strike' ? 2.3 : 0)) * 60)}, { render: false }); await __a.step(1); })()`);
    const { at, yaw } = await debug<{ at: P; yaw: number }>(page, '__a.smith()');
    const from = ([x, y, z]: P): P => [at[0] + Math.sin(yaw) * z + Math.cos(yaw) * x, at[1] + y, at[2] + Math.cos(yaw) * z - Math.sin(yaw) * x];
    const [e, l] = [from(eye), from(look)];
    await debug(page, `(async () => { __a.camera({x:${e[0]},y:${e[1]},z:${e[2]}},{x:${l[0]},y:${l[1]},z:${l[2]}}); await __a.step(2); })()`);
    await sharp(await page.screenshot({ type: 'png' })).jpeg({ quality: 88 }).toFile(`.shots/smith/${name}${hour === 11 ? '' : `-${hour}h`}.jpg`);
  }
  console.log(JSON.stringify(await debug(page, '__a.smith()')));
  if (errors.length) console.log('ERRORS', errors.slice(0, 5));
} finally {
  await closeBrowser(browser);
  own?.stop();
}
