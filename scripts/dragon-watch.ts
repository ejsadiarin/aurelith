/**
 * Does the white dragon greet and follow the hero (#265)? A hero walks into the hall, meets it, and goes round the throne on foot.
 * SMOKE_URL=… npx tsx scripts/dragon-watch.ts → .shots/dragon/watch-*.mp4; NOFILM=1 only checks.
 * PART=meet (the greeting) or round (the walk round the throne): two runs that need nothing from each other.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { KINGDOM, onAxis } from '../src/world/kingdom/plan';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

type P = [number, number, number];
/** In the castle's space: x to the side, y over the hall's floor, z out of the gate. */
const [cx, cz] = onAxis(0);
const [ax, az] = onAxis(1).map((v, i) => v - [cx, cz][i]);
const at = ([x, y, z]: P): P => [cx + ax * z + az * x, KINGDOM.capital.hillLevel + 0.16 + y, cz + az * z - ax * x];
const v = (p: P): string => `{x:${p[0]},y:${p[1]},z:${p[2]}}`;
/** Where to walk (x, z), or seconds to stand; `eye` and `look` fix the camera, else it follows the hero. */
type Scene = { to?: [number, number]; wait?: number; eye?: P; look?: P };
const left = { eye: [10.5, 5.5, 18] as P, look: [0, 4.5, -8] as P };
const right = { eye: [-10.5, 5.5, 18] as P, look: [0, 4.5, -8] as P };
const PARTS: Record<string, { from: [number, number]; scenes: Scene[] }> = {
  meet: { from: [0, 20], scenes: [{ to: [0, 8.5] }, { wait: 8.5 }] },
  round: { from: [0, 8.5], scenes: [{ to: [9, 5], ...left }, { to: [10, -5], ...left }, { wait: 2.5, ...left }, { to: [6.5, 0], ...right }, { to: [6.5, 7], ...right }, { to: [-6.5, 7], ...right }, { to: [-6.5, 0], ...right }, { to: [-10, -5], ...right }, { wait: 2.5, ...right }] },
};
const part = process.env.PART ?? 'meet';
const { from: start, scenes } = PARTS[part];
const browser = await launchChromium(false);
let bad = 0;
try {
  mkdirSync('.shots/dragon', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = captureErrors(page);
  await openGame(page, process.env.SMOKE_URL!, 'play=1&sandbox=1&seed=5&debug=1&mute=1&quality=high');
  await waitForPlaying(page, { timeout: 90_000 });
  await page.addStyleTag({ content: 'body > *:not(#game-root), #game-root > *:not(canvas) { visibility: hidden !important; }' });
  const [hx, , hz] = at([start[0], 0, start[1]]);
  await debug(page, `(() => { __a.mood.hour(11); __a.teleport(${hx}, ${hz}, 60); })()`);
  await page.waitForTimeout(2500);
  const hero = async (): Promise<[number, number]> => {
    const q = await debug<{ x: number; z: number }>(page, '(() => { const p = __a.state().player.pos; return { x: p.x, z: p.z }; })()');
    return [(q.x - cx) * az - (q.z - cz) * ax, (q.x - cx) * ax + (q.z - cz) * az];
  };
  await debug(page, '__a.pause(true)');
  const film = !process.env.NOFILM;
  const ff = film ? spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', '24', '-i', '-', '-c:v', 'libx264', '-crf', '21', '-pix_fmt', 'yuv420p', `.shots/dragon/watch-${part}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] }) : null;
  const dragon = (): Promise<{ look: [number, number]; greeting: number | null; doing: string }> => debug(page, '__a.dragon()');
  /** Frames for one call into the page: a film takes a picture after each. */
  const many = film ? 1 : 24;
  // Now and then the browser waits for a frame that never comes: move something, ask again.
  const picture = async (): Promise<Buffer> => {
    for (let k = 0; k < 5; k++) {
      try {
        return await page.screenshot({ type: 'jpeg', quality: 92, timeout: 2500 });
      } catch {
        console.log('  a picture did not come, again');
        await page.evaluate((o) => void (document.body.style.outline = `${o}px solid transparent`), k + 1);
      }
    }
    throw new Error('no picture');
  };
  let bowed = false;
  // In the page: walk or stand for some frames; true once there.
  const go = (to: [number, number] | undefined): string => `(async () => {
    for (let i = 0; i < ${many}; i++) {
      ${to ? `const p = __a.state().player.pos, x = p.x - ${cx}, z = p.z - ${cz};
      const dx = ${to[0]} - (x * ${az} - z * ${ax}), dz = ${to[1]} - (x * ${ax} + z * ${az});
      if (Math.hypot(dx, dz) < 0.7) return true;
      __a.view({ yaw: Math.atan2(-(${ax} * dz + ${az} * dx), -(${az} * dz - ${ax} * dx)), pitch: 0.02 });` : ''}
      await __a.step(1, { hz: 24 });
    }
    return false;
  })()`;
  for (const [n, s] of scenes.entries()) {
    await debug(page, s.eye ? `__a.camera(${v(at(s.eye))}, ${v(at(s.look!))})` : '__a.clearCamera()');
    if (s.to) await page.keyboard.down('KeyW');
    for (let i = 0; i < (s.wait ? s.wait * 24 : 240); i += many) {
      if (await debug<boolean>(page, go(s.to))) break;
      bowed ||= (await dragon()).greeting !== null;
      if (ff && !ff.stdin.write(await picture())) await new Promise((ok) => ff.stdin.once('drain', ok));
    }
    if (s.to) await page.keyboard.up('KeyW');
    const h = await hero();
    const d = await dragon();
    console.log(`scene ${n}: hero ${h.map((q) => q.toFixed(1)).join(', ')}, dragon ${d.doing} look ${d.look.map((q) => q.toFixed(2)).join(', ')}`);
    if (s.to && Math.hypot(h[0] - s.to[0], h[1] - s.to[1]) > 1) (bad++, console.log('✗ the hero did not get there'));
    if (s.wait && part === 'round' && Math.sign(d.look[0]) * Math.sign(h[0]) !== 1) (bad++, console.log('✗ it does not look to their side'));
  }
  if (!bowed) (bad++, console.log('✗ it did not greet'));
  if (ff) {
    ff.stdin.end();
    await new Promise((ok) => ff.once('close', ok));
  }
  const real = errors.filter((e) => !String(e).includes('403'));
  if (real.length) (bad++, console.log('ERRORS', real.slice(0, 3).join('\n').slice(0, 1500)));
} finally {
  await closeBrowser(browser);
}
console.log(bad ? `✗ ${bad} wrong` : '✓ it greets and follows');
process.exit(bad ? 1 : 0);
