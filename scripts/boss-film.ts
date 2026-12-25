/**
 * A film of the Faceless Blade's moves from the boss lab (#161), needs `vite` on LAB_URL:
 *   npx tsx scripts/boss-film.ts <name> → .shots/boss/<name>.mp4 (and a sheet of it)
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { closeBrowser, launchChromium } from './lib/harness';

type V = [number, number, number];
interface Film {
  seconds: number;
  beats: Array<[number, string]>;
  shots: Array<{ from: number; eye: V; look: V; fov?: number; drift?: V }>;
}
const FILMS: Record<string, Film> = {
  blade: {
    seconds: 33.5,
    beats: [[0, 'greet'], [6.2, 'circle'], [8.6, 'rising'], [9.75, 'falling'], [12, 'level'], [12.95, 'back'], [15, 'thrust'], [17.4, 'iai'], [21, 'turn'], [22.2, 'wheel'], [24.6, 'butt'], [25.5, 'guard'], [26.6, 'broken'], [30, 'come'], [31.5, 'run']],
    shots: [
      { from: 0, eye: [0.4, 1.45, 2.7], look: [0, 1.5, 0], drift: [-0.05, 0, 0.12] },
      { from: 5.7, eye: [1.5, 0.9, 4.4], look: [0, 1.0, 0] },
      { from: 8.4, eye: [2.0, 1.2, 4.6], look: [0, 1.25, 0.4] },
      { from: 11.6, eye: [-2.2, 1.4, 4.3], look: [0, 1.2, 0.4] },
      { from: 14.6, eye: [4.8, 1.25, 2.2], look: [0, 1.2, 0.6] },
      { from: 17.2, eye: [4.0, 0.7, 3.0], look: [0, 1.1, 0.5] },
      { from: 21, eye: [1.4, 2.1, 4.8], look: [0, 1.0, 0] },
      { from: 24.4, eye: [2.0, 1.2, 3.6], look: [0, 1.15, 0.2] },
      { from: 29.8, eye: [3.6, 1.1, 4.0], look: [0, 1.1, 0] },
    ],
  },
};
const name = process.argv[2] ?? 'blade';
const only = process.argv[3]?.split('-').map(Number);
const film = FILMS[name];
mkdirSync('.shots/boss', { recursive: true });
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('page error:', String(e).slice(0, 700)));
try {
  await page.goto(`${process.env.LAB_URL ?? 'http://localhost:5181'}/boss-lab.html?boss=blade`);
  await page.addStyleTag({ content: 'vite-error-overlay{display:none}' });
  await page.waitForFunction('window.__lab', null, { timeout: 20_000 });
  await page.evaluate(`__lab.roll(${JSON.stringify(film.beats)}, ${JSON.stringify(film.shots)})`);
  const out = `.shots/boss/${name}.mp4`;
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', '30', '-i', '-', '-c:v', 'libx264', '-preset', 'fast', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((r) => ff.on('close', r));
  const [from, to] = only ?? [0, film.seconds];
  const frames = Math.round(to * 30);
  for (let i = 0; i < frames; i += 15) {
    const shots = await page.evaluate<string[]>(`(() => { const c = document.querySelector('canvas'); const out = []; for (let i = 0; i < ${Math.min(15, frames - i)}; i++) { __lab.frame(1 / 30); if (${i} + i >= ${from * 30}) out.push(c.toDataURL('image/jpeg', 0.9).slice(23)); } return out; })()`);
    for (const s of shots) if (!ff.stdin.write(Buffer.from(s, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end();
  await done;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', out, '-vf', `fps=${(48 / (to - from)).toFixed(3)},scale=400:-1,tile=8x6`, '-frames:v', '1', `.shots/boss/${name}-sheet.jpg`]);
  console.log(out);
} finally {
  await closeBrowser(browser);
}
process.exit(0);
