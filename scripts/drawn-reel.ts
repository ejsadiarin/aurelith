/**
 * The drawn character in the game: npx tsx scripts/drawn-reel.ts [weapon] → .shots/drawn/game.mp4. SMOKE_URL: a vite dev server that is up
 * (the avatar lies outside of public/). A slow turn, the face, a run, two strikes.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const weapon = process.argv[2] ?? 'katana';
mkdirSync('.shots/drawn', { recursive: true });
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = captureErrors(page);
await openGame(page, process.env.SMOKE_URL ?? 'http://localhost:5181', `play=1&training=1&seed=5&debug=1&mute=1&hero=seraphine&weapon=${weapon}&vrm=/.cache/drawn.vrm`);
await waitForPlaying(page, { timeout: 60_000 });
await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #game-root canvas { visibility: visible !important; } vite-error-overlay { display: none; }' });
await debug(page, "(async () => { __a.settings.preset('high'); __a.training.toggle('noCooldowns', true); __a.training.toggle('godMode', true); __a.pause(); __a.mood?.hour?.(16.5); __a.arts.face(0); await __a.step(200, { render: false }); __a.arts.face(0); })()");
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '.shots/drawn/game.mp4'], { stdio: ['pipe', 'inherit', 'inherit'] });
const started = Date.now();
for (let f = 0; f < 420 && Date.now() - started < 75_000; f++) {
  if (f === 230) await debug(page, '(() => { const h = __a.state().player.pos; __a.physics.walkTo(h.x + 14, h.z + 3); })()');
  if (f === 330 || f === 352 || f === 374) await debug(page, "__a.verbs.press('basicAttack')").catch(() => undefined);
  const [turn, far, high, look] = f < 130 ? [f * 0.0483, 3.1, 1.05, 0.9] : f < 230 ? [-0.5 + (f - 130) * 0.01, 1.0, 1.5, 1.47] : f < 325 ? [0.5, 4.2, 1.3, 0.9] : [1.1, 3.8, 1.2, 0.95];
  await debug(page, `(async () => { const h = __a.state().player.pos; __a.camera({ x: h.x + Math.sin(${turn}) * ${far}, y: h.y + ${high}, z: h.z + Math.cos(${turn}) * ${far} }, { x: h.x, y: h.y + ${look}, z: h.z }); await __a.step(2); })()`);
  const shot = await page.screenshot({ type: 'jpeg', quality: 90, ...([3, 33, 65, 180, 290, 340].includes(f) ? { path: `.shots/drawn/game-${f}.jpg` } : {}) });
  if (!ff.stdin.write(shot)) await once(ff.stdin, 'drain');
}
ff.stdin.end();
await once(ff, 'close');
console.log(errors.length ? errors.slice(0, 3).join('\n').slice(0, 600) : 'no console errors', `${Math.round((Date.now() - started) / 1000)} s`);
await closeBrowser(browser);
process.exit(0);
