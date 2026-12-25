/**
 * Both heroes through the same steps with real keys, side by side (#143): walk, run, sprint, about-turn, stop, jump, running leap, idle.
 *   npx tsx scripts/duo-reel.ts <name> [seraphine] [elian]   → .shots/duo/<name>.mp4 and <name>.jpg
 * SMOKE_URL: a preview or a deploy that is up. LOOK=side|front. ONLY=walk,run,… picks scenes. VRM=/path.vrm puts an avatar under review on Elian.
 */
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const [name = 'duo', ...asked] = process.argv.slice(2);
const heroes = asked.length ? asked : ['seraphine', 'elian'];
const only = process.env.ONLY?.split(',');
const front = process.env.LOOK === 'front';
mkdirSync('.shots/duo', { recursive: true });

/** Keys to press (+) and let go (-), then seconds of it, and the moments kept for the sheet. */
const SCENES: ReadonlyArray<[id: string, keys: string[], seconds: number, stills: number[]]> = [
  ['stand', [], 0.9, [0.8]],
  ['walk', ['+ControlLeft', '+KeyW'], 2.4, [1.5, 1.75, 2]],
  ['run', ['-ControlLeft'], 2, [1.2, 1.35, 1.5]],
  ['sprint', ['+ShiftLeft'], 1.8, [1.2, 1.3, 1.4]],
  ['turn', ['-KeyW', '-ShiftLeft', '+KeyS'], 1.1, [0.13, 0.27]],
  ['stop', ['-KeyS'], 1.1, [0.13, 0.3]],
  ['jump', ['+Space'], 1.7, [0.33, 0.67, 0.93]],
  ['leap', ['-Space', '+KeyW'], 0.7, []],
  ['leap2', ['+Space'], 1.3, [0.33, 0.67, 0.9]],
  ['rest', ['-Space', '-KeyW'], 1.6, [1.5]],
];

const browser = await launchChromium();
for (const hero of heroes) {
  const page = await browser.newPage({ viewport: { width: 640, height: 600 } });
  const errors = captureErrors(page);
  const own = hero === 'elian' && process.env.VRM ? `&vrm=${process.env.VRM}` : '';
  await openGame(page, process.env.SMOKE_URL ?? 'http://localhost:5181', `play=1&training=1&seed=5&debug=1&mute=1&hero=${hero}&weapon=runehands${own}`);
  await waitForPlaying(page, { timeout: 90_000 });
  await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #game-root canvas { visibility: visible !important; } vite-error-overlay { display: none; }' });
  await debug(page, "(async () => { __a.settings.preset('high'); __a.pause(); __a.mood?.hour?.(12); __a.builds.unequip('weapon'); __a.stance.force('rest', true); await __a.step(120, { render: false }); })()");
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '21', '-pix_fmt', 'yuv420p', `.shots/duo/${name}-${hero}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
  let still = 0;
  for (const [id, keys, seconds, stills] of SCENES) {
    for (const key of keys) await (key[0] === '+' ? page.keyboard.down(key.slice(1)) : page.keyboard.up(key.slice(1)));
    if (only && !only.includes(id)) continue;
    const [x, y, z] = front ? [0.7, 1.35, -4] : [4, 1.2, -0.5];
    for (let f = 0; f < seconds * 30; f++) {
      await debug(page, `(async () => { const h = __a.state().player.pos; const g = __a.physics.groundAt?.(h.x, h.z); const y = Math.min(h.y, typeof g === 'number' ? g + 0.35 : h.y); __a.camera({ x: h.x + ${x}, y: y + ${y}, z: h.z + ${z} }, { x: h.x, y: y + 0.95, z: h.z }); await __a.step(2); })()`);
      const keep = stills.some((s) => Math.round(s * 30) === f);
      const shot = await page.screenshot({ type: 'jpeg', quality: 90, ...(keep ? { path: `.shots/duo/${name}-${hero}-${String(still++).padStart(2, '0')}.jpg` } : {}) });
      if (!ff.stdin.write(shot)) await once(ff.stdin, 'drain');
    }
  }
  ff.stdin.end();
  await once(ff, 'close');
  spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `.shots/duo/${name}-${hero}-%02d.jpg`, '-vf', `crop=400:520:120:50,tile=7x${Math.ceil(still / 7)}`, '-frames:v', '1', `.shots/duo/${name}-${hero}.jpg`], { stdio: 'inherit' });
  console.log(hero, still, 'stills', errors.length ? errors.slice(0, 3).join('\n').slice(0, 500) : 'no console errors');
  await page.close();
}
await closeBrowser(browser);
if (heroes.length > 1) {
  const both = (kind: string, stack: string): void => void spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...heroes.flatMap((h) => ['-i', `.shots/duo/${name}-${h}.${kind}`]), '-filter_complex', `${stack}=${heroes.length}`, ...(kind === 'mp4' ? ['-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'] : []), `.shots/duo/${name}.${kind}`], { stdio: 'inherit' });
  both('mp4', 'hstack');
  both('jpg', 'vstack');
}
process.exit(0);
