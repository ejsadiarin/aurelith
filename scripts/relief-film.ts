/**
 * #283: the change of the guard, filmed frame by frame: npx tsx scripts/relief-film.ts → .shots/people/relief-<post>.mp4, -sheet.jpg
 * SMOKE_URL= a server that runs · POST=stair|gate · HOUR=11 · STILLS=1 only the sheet.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { KINGDOM, onAxis } from '../src/world/kingdom/plan';
import { POSTS, RELIEF } from '../src/world/kingdom/relief';
import { closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const post = process.env.POST === 'gate' ? 1 : 0;
const name = ['stair', 'gate'][post];
const own = process.env.SMOKE_URL ? null : await startPreview(4347);
const browser = await launchChromium();
mkdirSync('.shots/people', { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await openGame(page, process.env.SMOKE_URL ?? own!.url, 'play=1&sandbox=1&seed=5&debug=1&mute=1&quality=high&hero=seraphine');
  await waitForPlaying(page, { timeout: 60_000 });
  await page.addStyleTag({ content: 'body > *:not(#game-root), #game-root > *:not(canvas) { visibility: hidden !important; }' });
  const { f } = POSTS[post];
  const y = KINGDOM.capital.innerLevel;
  const at = (df: number, s: number, up: number): string => {
    const [x, z] = onAxis(f + df, s);
    return `{ x: ${x}, y: ${y + up}, z: ${z} }`;
  };
  const [hx, hz] = onAxis(f + 10, 7.5);
  await debug(page, `(() => { __a.mood.hour(${process.env.HOUR ?? 11}); __a.teleport(${hx}, ${hz}); })()`);
  await page.waitForTimeout(6000);
  await debug(page, `__a.camera(${at(7.4, -7.2, 1.7)}, ${at(3.4, 0.6, 0.95)})`);
  await debug(page, '__a.pause(true)');
  // Steps with an even number end at the gate, the others at the stair.
  const clock = await debug<number>(page, '__a.citizens().clock');
  const wanted = RELIEF.step * (post ? 0 : 1) + 48;
  const wait = (((wanted - clock) % (RELIEF.step * 2)) + RELIEF.step * 2) % (RELIEF.step * 2);
  // One call makes 7200 steps at the most.
  for (let left = Math.round(wait * 60); left > 0; left -= 6000) await debug(page, `__a.step(${Math.min(left, 6000)}, { render: false })`);
  const stills: Buffer[] = [];
  const film = process.env.STILLS ? null : spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', '20', '-i', '-', '-c:v', 'libx264', '-crf', '23', '-pix_fmt', 'yuv420p', `.shots/people/relief-${name}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
  const frames = film ? 29 * 20 : 9;
  for (let i = 0; i < frames; i++) {
    await debug(page, `__a.step(${film ? 3 : 180})`);
    const jpg = await page.screenshot({ type: 'jpeg', quality: 88 });
    if (film && !film.stdin.write(jpg)) await new Promise((ok) => film.stdin.once('drain', ok));
    if (!film || i % 64 === 0) stills.push(jpg);
  }
  if (film) {
    film.stdin.end();
    await new Promise((ok) => film.once('close', ok));
  }
  const cells = await Promise.all(stills.slice(0, 9).map(async (b, i) => ({ input: await sharp(b).resize(640, 360).toBuffer(), left: (i % 3) * 640, top: Math.floor(i / 3) * 360 })));
  await sharp({ create: { width: 1920, height: 1080, channels: 3, background: '#000' } }).composite(cells).jpeg({ quality: 88 }).toFile(`.shots/people/relief-${name}-sheet.jpg`);
  console.log(`.shots/people/relief-${name}-sheet.jpg`);
} finally {
  await closeBrowser(browser);
  await own?.stop();
}
process.exit(0);
