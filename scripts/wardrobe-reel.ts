/**
 * Seraphine's wardrobe on film, in the Training Grounds: SMOKE_URL=<preview> npx tsx scripts/wardrobe-reel.ts [field,town,ritual]
 * → .shots/wardrobe/wardrobe.mp4 and stills. The Outfits tab with the real mouse, then each outfit: a turn, near by, a walk, a run, a jump, a cast.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const outfits = (process.argv[2] ?? 'field,town,ritual').split(',');
const OUT = '.shots/wardrobe';
mkdirSync(OUT, { recursive: true });
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = captureErrors(page);
await openGame(page, process.env.SMOKE_URL!, 'play=1&training=1&seed=1&debug=1&mute=1&hero=seraphine&weapon=staff');
await waitForPlaying(page, { timeout: 120_000 });
await page.click('#training-panel [data-tab="outfits"]');
for (const attire of outfits) {
  await page.click(`#training-panel [data-attire="${attire}"]`);
  await page.waitForFunction("document.querySelector('[data-page=\"outfits\"]').getAttribute('aria-busy') !== 'true'", null, { timeout: 30_000 });
  await page.waitForTimeout(1200);
  console.log(attire, 'worn by click:', await page.getAttribute(`#training-panel [data-attire="${attire}"]`, 'aria-pressed'), JSON.stringify(await debug(page, '(() => { const s = __a.state(); return { fps: s.fps, draws: s.drawCalls }; })()')));
  await page.screenshot({ path: `${OUT}/tab-${attire}.jpg`, type: 'jpeg', quality: 90 });
}
await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #game-root canvas, #reel-title { visibility: visible !important; } #reel-title { position: fixed; left: 48px; bottom: 40px; z-index: 99999; font: 600 30px Georgia, serif; color: #fff; text-shadow: 0 2px 10px #000a; }' });
await page.evaluate("document.body.insertAdjacentHTML('beforeend', '<div id=\"reel-title\"></div>')");
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${OUT}/wardrobe.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
const TURN = 100, NEAR = 145, WALK = 205, RUN = 275, JUMP = 320, END = 380;
for (const attire of outfits) {
  await debug(page, `__a.mood.wear('${attire}')`);
  await debug(page, "(async () => { __a.pause(); __a.training.reset(); __a.training.clear(); __a.teleport(0, 6); __a.stance.force('rest', true); __a.arts.face(0); await __a.step(120, { render: false }); __a.arts.face(0); })()");
  const start = await debug<{ x: number; z: number }>(page, '(() => { const h = __a.state().player.pos; return { x: h.x, z: h.z }; })()');
  let part = '';
  for (let f = 0; f < END; f++) {
    const now = f < TURN ? 'all round' : f < NEAR ? 'near by' : f < WALK ? 'walking' : f < RUN ? 'running' : f < JUMP ? 'jumping' : 'casting';
    if (now !== part) {
      part = now;
      await page.evaluate(`document.getElementById('reel-title').textContent = ${JSON.stringify(`${attire[0].toUpperCase()}${attire.slice(1)} · ${now}`)}`);
      if (now === 'walking') await page.keyboard.down('ControlLeft'), await page.keyboard.down('KeyW');
      if (now === 'running') await page.keyboard.up('ControlLeft');
      if (now === 'jumping') await page.keyboard.press('Space');
      if (now === 'casting') await page.keyboard.up('KeyW'), await debug(page, "(() => { const h = __a.state().player.pos; __a.cast('starfall', { target: { x: h.x + 4, z: h.z + 12 }, charge: 0.2 }); })()");
    }
    const a = (f / TURN) * Math.PI * 2;
    await debug(page, `(async () => { const s = __a.state().player, h = s.pos; const still = ${f < NEAR}; const t = still ? ${f < TURN ? a : 0.5} : (s.facing ?? 0) + ${1.25 - (f - NEAR) * 0.003}; const d = ${f < TURN ? 3.1 : f < NEAR ? 1.35 : 3.8}; const y = ${f >= TURN && f < NEAR ? 1.35 : 0.95}; __a.camera({ x: h.x + Math.sin(t) * d, y: h.y + y + 0.25, z: h.z + Math.cos(t) * d }, { x: h.x, y: h.y + y, z: h.z }); await __a.step(2); })()`);
    const still = ({ 0: 'front', 25: 'side', 50: 'back', 120: 'near', 185: 'walk', 250: 'run', 262: 'run2', 292: 'jump', 345: 'cast' } as Record<number, string>)[f];
    const shot = await page.screenshot({ type: 'jpeg', quality: 92, ...(still ? { path: `${OUT}/${attire}-${still}.jpg` } : {}) });
    if (!ff.stdin.write(shot)) await once(ff.stdin, 'drain');
  }
  const end = await debug<{ x: number; z: number }>(page, '(() => { const h = __a.state().player.pos; return { x: h.x, z: h.z }; })()');
  console.log(attire, 'moved', Math.hypot(end.x - start.x, end.z - start.z).toFixed(1), 'm');
}
ff.stdin.end();
await once(ff, 'close');
console.log(errors.length ? errors[0].slice(0, 300) : 'no console errors');
await closeBrowser(browser);
process.exit(errors.length ? 1 : 0);
