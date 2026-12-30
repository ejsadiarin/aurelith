/**
 * FILM=1: its flight as a film instead, frame by frame in the game's own time → .shots/dragon/flight.mp4
 */
/** The white dragon of Caldrath asleep, awake and on the wing (#265): SMOKE_URL=… npx tsx scripts/dragon-look.ts → .shots/dragon/life-*.jpg. ONLY=sleep,round */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { KINGDOM, onAxis } from '../src/world/kingdom/plan';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

type P = [number, number, number];
/** In the castle's space: x to the side, y over the hall's floor, z out of the gate. */
const [cx, cz] = onAxis(0);
const [ax, az] = onAxis(1).map((v, i) => v - [cx, cz][i]);
const at = ([x, y, z]: P): P => [cx + ax * z + az * x, KINGDOM.capital.hillLevel + 0.16 + y, cz + az * z - ax * x];
type Shot = { name: string; hour: number; doing: string; into: number; eye: P; look?: P; wait?: number };
const SHOTS: Shot[] = [
  { name: 'awake', hour: 11, doing: 'rest', into: 0, eye: [9, 4, 6], look: [-1, 5, -12] },
  { name: 'sleep', hour: 23, doing: 'rest', into: 0, eye: [9, 5, 4], look: [-1, 2, -11], wait: 9000 },
  { name: 'sleep-face', hour: 23, doing: 'rest', into: 0, eye: [6.5, 2.6, -1], look: [-0.5, 1.4, -5], wait: 9000 },
  { name: 'climb-1', hour: 11, doing: 'climb', into: 2, eye: [12, 6, 6], look: [-1, 16, -14] },
  { name: 'climb-2', hour: 11, doing: 'climb', into: 7, eye: [48, 104, 44], look: [0, 112, -12] },
  { name: 'round-1', hour: 11, doing: 'round', into: 6, eye: [54, 121, 138] },
  { name: 'round-2', hour: 11, doing: 'round', into: 34, eye: [205, 74, -160] },
  { name: 'round-3', hour: 16, doing: 'round', into: 70, eye: [-232, 66, -88] },
  { name: 'settle', hour: 11, doing: 'settle', into: 14.8, eye: [-58, 92, -8] },
  { name: 'perch-1', hour: 11, doing: 'perch', into: 9, eye: [-42, 93, -22], look: [-9, 94, -45] },
  { name: 'perch-2', hour: 16, doing: 'perch', into: 12, eye: [-30, 101, -66], look: [-10, 95, -45] },
  { name: 'perch-city', hour: 11, doing: 'perch', into: 9, eye: [-214, -22, 60], look: [-30, 58, -36] },
  { name: 'perch-front', hour: 16, doing: 'perch', into: 20, eye: [-226, -24, 196], look: [-24, 52, -36] },
  { name: 'leave', hour: 11, doing: 'leave', into: 0, eye: [-44, 90, -16], look: [-18, 94, -45], wait: 900 },
  { name: 'down', hour: 16, doing: 'down', into: 6.5, eye: [8, 22, 8] },
];
const browser = await launchChromium(false);
try {
  mkdirSync('.shots/dragon', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = captureErrors(page);
  await openGame(page, process.env.SMOKE_URL!, 'play=1&sandbox=1&seed=5&debug=1&mute=1&quality=high');
  await waitForPlaying(page, { timeout: 90_000 });
  await page.addStyleTag({ content: 'body > *:not(#game-root), #game-root > *:not(canvas) { visibility: hidden !important; }' });
  const [hx, hz] = onAxis(28, 12);
  await debug(page, `__a.teleport(${hx}, ${hz}, 60)`);
  await page.waitForTimeout(1500);
  const v = (p: P): string => `{x:${p[0]},y:${p[1]},z:${p[2]}}`;
  if (process.env.FILM) {
    /** Seconds, what it does, how far into it; the eye's way from a to b, looking at it (`up` metres over its middle) or at a fixed point. `by`: the eye flies along with it. */
    const scenes: Array<{ s: number; hour: number; doing: string; into: number; a: P; b: P; look?: P; up?: number; by?: boolean }> = [
      { s: 5.2, hour: 11, doing: 'crouch', into: 0, a: [7, 2.4, 11], b: [6, 2.6, 7], up: 3 },
      { s: 4.2, hour: 11, doing: 'climb', into: 5.6, a: [58, 116, 46], b: [52, 122, 52], up: 0 },
      { s: 5, hour: 11, doing: 'round', into: 9, a: [-17, 1, 24], b: [-24, 3, 6], up: 0, by: true },
      { s: 5.5, hour: 11, doing: 'round', into: 30, a: [22, 15, 24], b: [26, 12, 10], up: -3, by: true },
      { s: 5, hour: 17.4, doing: 'round', into: 74, a: [-20, -6, 22], b: [-6, -7, 27], up: 0, by: true },
      { s: 4.6, hour: 17.6, doing: 'down', into: 5.6, a: [11, 3, 6], b: [9, 3, 7], up: 2 },
      { s: 4, hour: 23, doing: 'rest', into: 0, a: [11, 4, 1], b: [9, 3, -1], look: [-1, 1.6, -9] },
    ];
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', '24', '-i', '-', '-c:v', 'libx264', '-crf', '21', '-pix_fmt', 'yuv420p', `.shots/dragon/flight-${process.env.FILM}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
    const [first, last] = process.env.FILM.split('-').map(Number);
    for (const c of scenes.slice(first, last)) {
      await debug(page, `(() => { __a.mood.hour(${c.hour}); __a.pause(true); })()`);
      await debug(page, `__a.camera(${v(at(c.a))}, ${v(at(c.look ?? [0, 20, -12]))})`);
      // Dusk and sleep need a moment before the picture runs.
      if (c.hour === 23) await debug(page, "(async () => { __a.dragon('rest', 0); await __a.step(190, { hz: 24 }); })()");
      await debug(page, `(async () => { ${c.hour === 23 ? '' : `__a.dragon('${c.doing}', ${c.into});`} await __a.step(12, { hz: 24 }); })()`);
      const n = Math.round(c.s * 24);
      for (let i = 0; i < n; i++) {
        const k = i / n;
        const d = await debug<{ at: P }>(page, '__a.dragon()');
        const eye = c.a.map((q, j) => q + (c.b[j] - q) * k + (c.by ? d.at[j] : 0)) as P;
        await debug(page, `(async () => { __a.camera(${v(at(eye))}, ${v(at(c.look ?? [d.at[0], d.at[1] + 2.9 + (c.up ?? 0), d.at[2]]))}); await __a.step(1, { hz: 24 }); })()`);
        const jpg = await page.screenshot({ type: 'jpeg', quality: 92 });
        if (!ff.stdin.write(jpg)) await new Promise((ok) => ff.stdin.once('drain', ok));
      }
      console.log('scene', c.doing);
    }
    ff.stdin.end();
    await new Promise((ok) => ff.once('close', ok));
    await closeBrowser(browser);
    process.exit(0);
  }
  const only = process.env.ONLY?.split(',');
  for (const s of SHOTS) {
    if (only && !only.some((o) => s.name.startsWith(o))) continue;
    await debug(page, `(() => { __a.mood.hour(${s.hour}); __a.dragon('${s.doing}', ${s.into}); })()`);
    if (s.look) await debug(page, `__a.camera(${v(at(s.eye))}, ${v(at(s.look))})`);
    await page.waitForTimeout(s.wait ?? 900);
    if (!s.look) {
      const d = await debug<{ at: P }>(page, '__a.dragon()');
      await debug(page, `__a.camera(${v(at(s.eye))}, ${v(at([d.at[0], d.at[1] + 3, d.at[2]]))})`);
      await page.waitForTimeout(250);
    }
    await sharp(await page.screenshot({ type: 'png' })).jpeg({ quality: 88 }).toFile(`.shots/dragon/life-${s.name}.jpg`);
    console.log(s.name, JSON.stringify(await debug(page, '__a.dragon()')));
  }
  if (errors.length) console.log('ERRORS', errors.filter((e) => !String(e).includes('403')).slice(0, 3).join('\n').slice(0, 1500));
} finally {
  await closeBrowser(browser);
}
process.exit(0);
