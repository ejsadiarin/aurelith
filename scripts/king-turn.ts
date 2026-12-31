/**
 * Darius turning grave, frame by frame (#281): npx tsx scripts/king-turn.ts → .shots/king/turn-<name>.jpg (eight frames each) and aura-*.jpg
 * SMOKE_URL= a server that runs · ONLY=throne-front,throne-side,city-front,city-side,aura · HOUR=11
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { KINGDOM, onAxis } from '../src/world/kingdom/plan';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

type P = [number, number, number];
/** Seconds into it. */
const TIMES = [0.3, 0.9, 1.4, 1.8, 2.15, 2.32, 2.55, 3.6];
/** Eye and look, metres from his feet in the castle's axes (x aside, y up, z out of the gate). */
const VIEWS: Record<string, [place: 'throne' | 'city' | 'dragon', eye: P, look: P]> = {
  'throne-front': ['throne', [0.4, 1.5, 4.2], [0, 1.1, 0]],
  'throne-side': ['throne', [3.6, 1.5, 2.2], [0, 1.1, 0]],
  'city-front': ['city', [1.6, 1.5, 3.4], [0, 1.05, 0]],
  'city-side': ['city', [3.8, 1.5, -0.6], [0, 1.05, 0]],
};
const STILLS: Record<string, [place: 'throne' | 'city' | 'dragon', eye: P, look: P]> = {
  'aura-throne': ['throne', [0.3, 1.3, 3.6], [0, 1.15, 0]],
  'aura-throne-near': ['throne', [0.1, 1.45, 2.3], [0, 1.3, 0]],
  'aura-hall': ['throne', [2.5, 1.4, 9], [0, 1.6, 0]],
  'aura-city': ['city', [1.2, 1.5, 2.8], [0, 1.15, 0]],
  'aura-city-back': ['city', [-1.8, 1.6, -3.2], [0, 1.1, 0]],
  'aura-dragon': ['dragon', [1.5, 1.6, 3.4], [0, 1.1, 0]],
};
const own = process.env.SMOKE_URL ? null : await startPreview(4347);
const browser = await launchChromium(false);
try {
  mkdirSync('.shots/king', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 960, height: 720 } });
  const errors = captureErrors(page);
  await openGame(page, process.env.SMOKE_URL ?? own!.url, 'play=1&sandbox=1&seed=5&debug=1&mute=1&quality=high');
  await waitForPlaying(page, { timeout: 180_000 });
  await page.addStyleTag({ content: 'body > *:not(#game-root), #game-root > *:not(canvas) { visibility: hidden !important; }' });
  const [cx, cz] = onAxis(0);
  const [ax, az] = onAxis(1).map((v, i) => v - [cx, cz][i]);
  const hall: P = [cx + ax * 9, KINGDOM.capital.hillLevel + 0.7, cz + az * 9];
  const tp = (p: P): Promise<unknown> => debug(page, `__a.teleport(${p[0]}, ${p[2]}, ${p[1]})`);
  const step = (s: number): Promise<unknown> => debug(page, `(async () => { await __a.step(${Math.max(1, Math.round(s * 60) - 1)}, { render: false }); await __a.step(1); })()`);
  await debug(page, `__a.mood.hour(${Number(process.env.HOUR ?? 11)})`);
  await tp(hall);
  for (let i = 0; i < 80 && !(await debug(page, '__a.king()')); i++) await page.waitForTimeout(500);
  const only = process.env.ONLY?.split(',');
  let last = '';
  const go = async (place: string, eye: P, look: P): Promise<void> => {
    if (place !== last) {
      if (place === 'dragon') await debug(page, "__a.dragon('rest')");
      if (place !== 'city') await tp(hall);
      await debug(page, `__a.king({ place: '${place}', grave: false })`);
      if (place === 'city') await tp(onAxis(350, 9).reduce((p, v, i) => ((p[i * 2] = v), p), [0, KINGDOM.capital.level + 1, 0] as P));
      last = place;
      await page.waitForTimeout(place === 'dragon' ? 6000 : 1800);
    }
    const { at } = await debug<{ at: P }>(page, '__a.king()');
    if (place === 'throne') [at[0], at[2]] = onAxis(0);
    const [e, l] = [eye, look].map((p) => [at[0] + ax * p[2] + az * p[0], at[1] + p[1], at[2] + az * p[2] - ax * p[0]]);
    await debug(page, `__a.camera({x:${e[0]},y:${e[1]},z:${e[2]}},{x:${l[0]},y:${l[1]},z:${l[2]}})`);
  };
  for (const [name, [place, eye, look]] of Object.entries(VIEWS)) {
    if (only && !only.some((o) => name.includes(o))) continue;
    await go(place, eye, look);
    await debug(page, '__a.pause(true)');
    await debug(page, '__a.king({ grave: false })');
    await step(3);
    await debug(page, '__a.king({ grave: true })');
    const frames: Buffer[] = [];
    let t = 0;
    for (const at of TIMES) {
      await step(at - t);
      t = at;
      frames.push(await sharp(await page.screenshot({ type: 'png' })).resize(480, 360).toBuffer());
    }
    await sharp({ create: { width: 1920, height: 720, channels: 3, background: '#000' } }).composite(frames.map((input, i) => ({ input, left: (i % 4) * 480, top: Math.floor(i / 4) * 360 }))).jpeg({ quality: 88 }).toFile(`.shots/king/turn-${name}.jpg`);
    await debug(page, '__a.king({ grave: false })');
    await debug(page, '__a.pause(false)');
    console.log(name);
  }
  for (const [name, [place, eye, look]] of Object.entries(STILLS)) {
    if (only && !only.some((o) => name.includes(o))) continue;
    await go(place, eye, look);
    await debug(page, '__a.king({ grave: true })');
    await page.waitForTimeout(5200);
    await sharp(await page.screenshot({ type: 'png' })).jpeg({ quality: 90 }).toFile(`.shots/king/${name}.jpg`);
    console.log(name);
  }
  if (errors.length) console.log('ERRORS', errors.slice(0, 5));
} finally {
  await closeBrowser(browser);
  own?.stop();
}
