/**
 * The heroes on film (#149): npx tsx scripts/hero-reel.ts <hero> [attire] → .shots/showcase/heroes/<hero>-<attire>.mp4.
 * On the beach in the golden hour: a slow turn, the face near by, a run along the water. SMOKE_URL: a preview that is up.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const [hero = 'seraphine', attire = 'seaside'] = process.argv.slice(2);
const OUT = '.shots/showcase/heroes';
mkdirSync(OUT, { recursive: true });
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = captureErrors(page);
await openGame(page, process.env.SMOKE_URL!, `play=1&sandbox=1&seed=5&debug=1&mute=1&hero=${hero}`);
await waitForPlaying(page, { timeout: 120_000 });
await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #game-root canvas { visibility: visible !important; }' });
await debug(page, "__a.settings.preset('high')");
if (!(await debug<boolean>(page, `__a.mood.wear('${attire}')`))) throw new Error(`${hero} has no ${attire}`);
await debug(page, '(async () => { __a.pause(); __a.mood.hour(17.6); __a.teleport(-112, 852); __a.arts.face(-0.9); await __a.step(420, { render: false }); __a.arts.face(-0.9); })()');
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${OUT}/${hero}-${attire}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
const eyes = hero === 'elian' ? 1.7 : 1.62;
for (let f = 0; f < 330; f++) {
  if (f === 210) await debug(page, '(() => { const h = __a.state().player.pos; __a.physics.walkTo(h.x + 40, h.z + 6); })()');
  // Full figure, then the face, then the run from the side.
  const [turn, far, high, look] = f < 110 ? [-0.9 + 0.9 - f * 0.012, 2.7, 1.25, 0.95] : f < 210 ? [-0.9 + 0.45 - (f - 110) * 0.007, 0.85, eyes + 0.02, eyes - 0.05] : [0.1 + (f - 210) * 0.004, 4.2, 1.5, 0.95];
  await debug(page, `(async () => { const h = __a.state().player.pos; const e = { x: h.x + Math.sin(${turn}) * ${far}, z: h.z + Math.cos(${turn}) * ${far} }; __a.camera({ x: e.x, y: Math.max(h.y + ${high}, __a.terrain.heightAt(e.x, e.z) + 0.3), z: e.z }, { x: h.x, y: h.y + ${look}, z: h.z }); await __a.step(2); })()`);
  const shot = await page.screenshot({ type: 'jpeg', quality: 92, ...([60, 160, 270].includes(f) ? { path: `${OUT}/${hero}-${attire}-${f}.jpg` } : {}) });
  if (!ff.stdin.write(shot)) await once(ff.stdin, 'drain');
}
ff.stdin.end();
await once(ff, 'close');
console.log(errors.length ? errors[0].slice(0, 300) : `${hero} ${attire}: no console errors`);
await closeBrowser(browser);
process.exit(errors.length ? 1 : 0);
