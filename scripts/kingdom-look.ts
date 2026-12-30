/**
 * The kingdom's grey plan in pictures and as one walk (#264): npx tsx scripts/kingdom-look.ts → .shots/kingdom/
 * SMOKE_URL= a server that runs · ROYAL=ribs|crown|perch · FILM=1 also walks from the road to the royal castle.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const royal = process.env.ROYAL ?? 'ribs';
type P = [number, number, number];
/** Name, hero (x, z), eye and look; heights are metres over the sea. */
const POSES: Array<[string, [number, number], P, P]> = [
  ['1-road', [-440, 604], [-428, 14, 612], [-700, 24, 545]],
  ['2-bridge', [-512, 560], [-500, 10.4, 563], [-760, 19, 558]],
  ['3-hall', [-782, 560], [-773, 10, 562], [-868, 20, 559]],
  ['4-first-view', [-884, 560], [-872, 22, 562], [-1150, 34, 440]],
  ['5-kings-way', [-985, 546], [-976, 9.5, 549], [-1190, 50, 420]],
  ['6-market', [-1034, 540], [-1020, 10.5, 548], [-1130, 24, 455]],
  ['7-ramp', [-1130, 453], [-1120, 19, 464], [-1212, 72, 362]],
  ['8-back-over-the-city', [-1186, 392], [-1194, 49, 383], [-960, 12, 545]],
  ['9-from-above', [-1000, 700], [-880, 190, 800], [-1090, 0, 470]],
];
const WALK: P[] = [[-440, 13, 606], [-500, 10, 561], [-600, 9.6, 560], [-700, 9.6, 560], [-775, 10, 560], [-866, 19.8, 560], [-886, 20, 560], [-932, 8.6, 556], [-985, 8.6, 547], [-1030, 9, 536], [-1106, 17, 482], [-1134, 19, 448], [-1182, 46.5, 395], [-1192, 47, 384]];

const own = process.env.SMOKE_URL ? null : await startPreview(4346);
const browser = await launchChromium(false);
try {
  mkdirSync('.shots/kingdom', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  await openGame(page, process.env.SMOKE_URL ?? own!.url, `play=1&sandbox=1&seed=5&debug=1&mute=1&royal=${royal}`);
  await waitForPlaying(page, { timeout: 180_000 });
  await page.addStyleTag({ content: 'body > *:not(#game-root), #game-root > *:not(canvas) { visibility: hidden !important; }' });
  await debug(page, "(() => { __a.settings.preset('high'); __a.settings.set('graphics.fpsCap', 0); })()");
  const cam = (e: P, l: P): Promise<unknown> => debug(page, `__a.camera({x:${e[0]},y:${e[1]},z:${e[2]}},{x:${l[0]},y:${l[1]},z:${l[2]}})`);
  const only = process.env.ONLY?.split(',');
  for (const [name, [x, z], eye, look] of POSES) {
    if (only && !only.some((o) => name.startsWith(o))) continue;
    await debug(page, `__a.teleport(${x}, ${z})`);
    await cam(eye, look);
    await page.waitForTimeout(2600);
    const s = await debug<{ fps: number; drawCalls: number }>(page, '__a.state()');
    console.log(`${name} ${s.fps.toFixed(0)} fps · ${s.drawCalls} draws`);
    await sharp(await page.screenshot({ type: 'png' })).jpeg({ quality: 88 }).toFile(`.shots/kingdom/${royal}-${name}.jpg`);
  }
  if (process.env.FILM) {
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', '24', '-i', '-', '-c:v', 'libx264', '-crf', '24', '-pix_fmt', 'yuv420p', `.shots/kingdom/walk-${royal}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
    const run = [0];
    for (let i = 1; i < WALK.length; i++) run.push(run[i - 1] + Math.hypot(WALK[i][0] - WALK[i - 1][0], WALK[i][2] - WALK[i - 1][2]));
    const along = (d: number): P => {
      let k = 1;
      while (k < WALK.length - 1 && run[k] < d) k++;
      const t = Math.min(1, Math.max(0, (d - run[k - 1]) / (run[k] - run[k - 1])));
      return [0, 1, 2].map((c) => WALK[k - 1][c] + (WALK[k][c] - WALK[k - 1][c]) * t) as P;
    };
    const smooth = (d: number, r: number): P => [0, 1, 2].map((c) => [-1, -0.5, 0, 0.5, 1].reduce((sum, o) => sum + along(d + o * r)[c], 0) / 5) as P;
    let last = -1e9;
    for (let d = 0; d < run[run.length - 1]; d += 0.75) {
      if (d - last > 25) {
        const [x, , z] = along(Math.max(0, d - 6));
        await debug(page, `__a.teleport(${x}, ${z})`);
        last = d;
      }
      const [eye, look] = [smooth(d, 8), smooth(d + 38, 16)];
      await cam(eye, [look[0], look[1] + 5, look[2]]);
      const jpg = await page.screenshot({ type: 'jpeg', quality: 90 });
      if (!ff.stdin.write(jpg)) await new Promise((ok) => ff.stdin.once('drain', ok));
    }
    ff.stdin.end();
    await new Promise((ok) => ff.once('close', ok));
  }
  if (errors.length) console.log('ERRORS', errors.slice(0, 3).join('\n').slice(0, 1200));
} finally {
  await closeBrowser(browser);
  await own?.stop();
}
process.exit(0);
