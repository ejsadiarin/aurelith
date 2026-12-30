/** Caldrath's people in pictures, and what they cost (#266): SMOKE_URL=… npx tsx scripts/people-look.ts → .shots/people/. ONLY=market,ring HOUR=21 */
import { mkdirSync } from 'node:fs';
import { KINGDOM, onAxis } from '../src/world/kingdom/plan';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

type P = [number, number, number];
const on = (f: number, s: number, y: number): P => {
  const [x, z] = onAxis(f, s);
  return [x, y, z];
};
const [sx, sz] = onAxis(-172, -286);
const c = KINGDOM.capital;
const long = Math.hypot(c.x - sx, c.z - sz);
const [ux, uz] = [(c.x - sx) / long, (c.z - sz) / long];
const school = (f: number, q: number, y: number): P => [sx + ux * f - uz * q, y, sz + uz * f + ux * q];
/** Name, eye, look; the hero stands behind the eye. */
const SHOTS: Array<[string, P, P]> = [
  ['market', on(352, -10, 18.6), on(322, 8, 17)],
  ['market-wide', on(372, 4, 24), on(320, -4, 16)],
  ['stall', on(330, 27.5, 18), on(326, 34, 17.4)],
  ['gate', on(452, -3, 18.6), on(436, 6, 18)],
  ['ring', on(281, 60, 18.4), on(276, 90, 17.2)],
  ['nobles', on(-78, 128, 26.8), on(-56, 152, 25)],
  ['drill', school(24, 82, 19), school(8, 96, 17.6)],
  ['park', school(28, -5, 19), school(16, 6, 17.6)],
];
const browser = await launchChromium(false);
try {
  mkdirSync('.shots/people', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  await openGame(page, process.env.SMOKE_URL!, 'play=1&sandbox=1&seed=5&debug=1&mute=1&quality=high');
  await waitForPlaying(page, { timeout: 90_000 });
  await page.addStyleTag({ content: 'body > *:not(#game-root), #game-root > *:not(canvas) { visibility: hidden !important; }' });
  const v = (p: P): string => `{x:${p[0]},y:${p[1]},z:${p[2]}}`;
  await debug(page, `__a.mood.hour(${process.env.HOUR ?? 11})`);
  const only = process.env.ONLY?.split(',');
  for (const [name, eye, look] of SHOTS) {
    if (only && !only.includes(name)) continue;
    const back: P = [eye[0] + (eye[0] - look[0]) * 0.4, 0, eye[2] + (eye[2] - look[2]) * 0.4];
    await debug(page, `(() => { __a.teleport(${back[0]}, ${back[2]}); __a.camera(${v(eye)}, ${v(look)}); })()`);
    for (let i = 0; i < 40; i++) {
      const s = await debug<{ triangles: Record<string, number[]> } | null>(page, '__a.citizens()');
      if (s && Object.keys(s.triangles).length >= Number(process.env.KINDS ?? 4)) break;
      await page.waitForTimeout(250);
    }
    await page.waitForTimeout(1300);
    await page.screenshot({ path: `.shots/people/${name}.jpg`, type: 'jpeg', quality: 88 });
    const s = await debug<{ people: number; bodies: number; drawn: number[]; triangles: unknown }>(page, '__a.citizens()');
    const perf = await debug<{ fps: number; drawCalls: number; triangles: number }>(page, '__a.perf()');
    console.log(name, s ? `${s.bodies} bodies, drawn ${s.drawn.join('+')} of ${s.people}` : 'no crowd', `${perf.fps.toFixed(0)} fps, ${perf.drawCalls} draws, ${(perf.triangles / 1e6).toFixed(2)} M triangles`);
    if (name === SHOTS[0][0]) console.log(JSON.stringify(s?.triangles));
  }
  const real = errors.filter((e) => !String(e).includes('403'));
  if (real.length) console.log('ERRORS', real.slice(0, 2).join('\n').slice(0, 1800));
} finally {
  await closeBrowser(browser);
}
process.exit(0);
