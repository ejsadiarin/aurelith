/**
 * How a character stands, runs and strikes in the game: npx tsx scripts/drawn-reel.ts [seraphine|elian|/path.vrm ...] → .shots/drawn/game-<who>.mp4
 * SMOKE_URL: a vite dev server that is up (an avatar under review lies outside of public/). WEAPON: katana.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const who = process.argv.slice(2);
const weapon = process.env.WEAPON ?? 'katana';
mkdirSync('.shots/drawn', { recursive: true });
const browser = await launchChromium();
// One after another by default: three at once starve the graphics card.
for (const one of who.length ? who : ['/.cache/drawn.vrm', 'seraphine', 'elian']) {
  const own = one.startsWith('/');
  const name = own ? 'drawn' : one;
  const page = await browser.newPage({ viewport: { width: 960, height: 720 } });
  const errors = captureErrors(page);
  await openGame(page, process.env.SMOKE_URL ?? 'http://localhost:5181', `play=1&training=1&seed=5&debug=1&mute=1&hero=${own ? 'seraphine' : one}&weapon=${weapon}${own ? `&vrm=${one}` : ''}`);
  await waitForPlaying(page, { timeout: 90_000 });
  await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #game-root canvas { visibility: visible !important; } vite-error-overlay { display: none; }' });
  await debug(page, "(async () => { __a.settings.preset('high'); __a.training.toggle('noCooldowns', true); __a.training.toggle('godMode', true); __a.pause(); __a.mood?.hour?.(12); __a.stance.force('rest', true); __a.arts.face(0); await __a.step(200, { render: false }); __a.arts.face(0); })()");
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `.shots/drawn/game-${name}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
  const struck: unknown[] = [];
  for (let f = 0; f < 300; f++) {
    if (f === 130) await debug(page, '(() => { const h = __a.state().player.pos; __a.physics.walkTo(h.x + 9, h.z + 2); })()');
    if (f === 205) await debug(page, "(() => { const h = __a.state().player.pos; __a.stance.force('ready'); __a.training.spawn('sentinel', h.x + 2.3, h.z + 0.4); })()");
    if (f === 232 || f === 254 || f === 276) struck.push(await debug(page, '(() => { if (!__a.verbs.state().lock) __a.verbs.lock(); return __a.verbs.attack(); })()'));
    const [turn, far, high, look] = f < 90 ? [f * 0.0698, 3.2, 1.05, 0.9] : f < 130 ? [-0.4 + (f - 90) * 0.02, 1.15, 1.5, 1.42] : f < 205 ? [0.9, 3.9, 1.25, 0.9] : [-0.55, 4.3, 1.35, 0.95];
    await debug(page, `(async () => { const h = __a.state().player.pos; __a.camera({ x: h.x + Math.sin(${turn}) * ${far}, y: h.y + ${high}, z: h.z + Math.cos(${turn}) * ${far} }, { x: h.x, y: h.y + ${look}, z: h.z }); await __a.step(2); })()`);
    const shot = await page.screenshot({ type: 'jpeg', quality: 90, ...([2, 22, 45, 100, 128, 150, 200, 228, 238, 262].includes(f) ? { path: `.shots/drawn/${name}-${String(f).padStart(3, '0')}.jpg` } : {}) });
    if (!ff.stdin.write(shot)) await once(ff.stdin, 'drain');
  }
  ff.stdin.end();
  await once(ff, 'close');
  console.log(name, 'strikes', struck.join(' '), errors.length ? errors.slice(0, 3).join('\n').slice(0, 600) : 'no console errors');
  await page.close();
}
await closeBrowser(browser);
process.exit(0);
