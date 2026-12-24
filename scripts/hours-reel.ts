/**
 * A day in one place on film (#138): npx tsx scripts/hours-reel.ts <place> [seconds] → .shots/showcase/hours/<place>.mp4.
 * SMOKE_URL: a preview that is up. `fight` stands Hollow round the hero at night for a look at how they read (a picture).
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

/** Eye x, z, height over the ground; look at x, z, height. */
const PLACES: Record<string, [number, number, number, number, number, number]> = {
  tree: [-14, 62, 5, -52, 28, 12], beach: [-60, 822, 3, 300, 960, 4], lake: [-60, -500, 3, -50, -640, 3], village: [600, 260, 25, 690, 180, 10], steppe: [716, -690, 4, 760, -745, 10], valley: [0, 60, 30, 0, -200, 20],
};
const place = process.argv[2] ?? 'tree';
const frames = Math.round(Number(process.argv[3] ?? 12) * 30);
const OUT = '.shots/showcase/hours';
mkdirSync(OUT, { recursive: true });
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = captureErrors(page);
await openGame(page, process.env.SMOKE_URL!, 'play=1&sandbox=1&seed=5&debug=1&mute=1');
await waitForPlaying(page, { timeout: 120_000 });
await debug(page, "__a.settings.preset('high')");
if (place === 'fight') {
  for (const hour of [19.9, 23]) {
    await debug(page, `(async () => { __a.pause(); __a.mood.hour(${hour}); __a.teleport(0, 20); await __a.step(20, { render: false }); const p = __a.state().player.pos; ['husk', 'golem', 'archer', 'wisp'].forEach((k, i) => __a.spawnEnemy(k, p.x + (i - 1.5) * 3.4, p.z - 9)); await __a.step(70); __a.cast('purple', { target: { x: p.x, z: p.z - 9 }, charge: 0.6 }); await __a.step(34); })()`);
    await page.screenshot({ path: `${OUT}/fight-${hour}.jpg`, type: 'jpeg', quality: 88 });
  }
} else {
  await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #game-root canvas { visibility: visible !important; }' });
  const [x, z, h, lx, lz, lh] = PLACES[place];
  await debug(page, `(async () => { __a.pause(); __a.mood.hour(5); __a.teleport(${x}, ${z}); await __a.step(20); const g = (x, z) => Math.max(0, __a.terrain.heightAt(x, z)); __a.camera({ x: ${x}, y: g(${x}, ${z}) + ${h}, z: ${z} }, { x: ${lx}, y: g(${lx}, ${lz}) + ${lh}, z: ${lz} }); await __a.step(20); })()`);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${OUT}/${place}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let f = 0; f < frames; f++) {
    await debug(page, `(async () => { __a.mood.hour((5 + ${(f / frames) * 21}) % 24); await __a.step(2); })()`);
    if (!ff.stdin.write(await page.screenshot({ type: 'jpeg', quality: 90 }))) await once(ff.stdin, 'drain');
  }
  ff.stdin.end();
  await once(ff, 'close');
}
console.log(errors.length ? errors[0].slice(0, 300) : `${place}: no console errors`);
await closeBrowser(browser);
process.exit(errors.length ? 1 : 0);
