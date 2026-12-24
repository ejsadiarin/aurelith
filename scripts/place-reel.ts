/**
 * What each place sounds like (#134): renders its beds and one performance in the game's own mix, writes a WAV per place and
 * measures how different they are. `npx tsx scripts/place-reel.ts [form] [seconds]` against `SMOKE_URL` (or its own preview).
 * `REEL=1` also joins them in a shuffled order into `.shots/sound/blind.mp3`, with the answers in `answers.txt`.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const near = { brook: 0, shore: 0, fall: 0, homes: 0 };
const PLACES = [
  ['skyfall', near], ['sakura', { ...near, shore: 0.7 }], ['hearth', { ...near, homes: 0.7 }],
  ['beach', near], ['glowcap', { ...near, brook: 0.6 }], ['aurora', near], ['cloudsea', near],
] as const;
const form = Number(process.argv[2] ?? 0);
const seconds = Number(process.argv[3] ?? 30);
const dir = '.shots/sound';
mkdirSync(dir, { recursive: true });

function wav(pcm: Buffer): Buffer {
  // The browser's own rate.
  const RATE = Math.round(pcm.length / 4 / seconds);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

const preview = process.env.SMOKE_URL ? null : await startPreview(4194);
const browser = await launchChromium(false, ['--autoplay-policy=no-user-gesture-required']);
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 200 } });
  await openGame(page, process.env.SMOKE_URL ?? preview!.url, 'play=1&training=1&quality=low&debug=1');
  await waitForPlaying(page, { timeout: 120_000 });
  await page.mouse.click(160, 100);
  await debug(page, '__a.audio.init()');
  for (const [id, around] of PLACES) {
    const pcm = Buffer.from(await debug<string>(page, `__a.audio.place('${id}', ${JSON.stringify(around)}, ${form}, ${seconds})`), 'base64');
    writeFileSync(`${dir}/${id}-${form}.wav`, wav(pcm));
  }
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
if (process.env.REEL) {
  const order = PLACES.map(([id]) => id as string).sort(() => Math.random() - 0.5);
  const inputs = order.flatMap((id) => ['-i', `${dir}/${id}-${form}.wav`]);
  const cut = order.map((_, i) => `[${i}]afade=t=in:d=0.4,afade=t=out:st=${seconds - 1.5}:d=1.5,apad=pad_dur=1.5[a${i}]`).join(';');
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', `${cut};${order.map((_, i) => `[a${i}]`).join('')}concat=n=${order.length}:v=0:a=1,loudnorm=I=-18:TP=-2[o]`, '-map', '[o]', '-ar', '44100', '-b:a', '192k', `${dir}/blind.mp3`]);
  writeFileSync(`${dir}/answers.txt`, order.map((id, i) => `${i + 1}. ${id}`).join('\n') + '\n');
}
