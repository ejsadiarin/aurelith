/**
 * Fixed-timestep frame capture (#2). Review smoothness frame by frame, then
 * assemble a GIF/WebM with ffmpeg when available.
 *
 *   npm run clip -- starfall -- --frames 60 --fps 30 --setup "__aurelith.cast('starfall')"
 *   npm run clip -- dash -- --gif
 *
 * PNGs go to .shots/<name>/frame-0001.png; --gif writes docs/shots/<name>.gif.
 */
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { which } from './lib/env';
import { launchChromium, closeBrowser, captureErrors, openGame, startPreview, waitForPlaying } from './lib/harness';

interface Args {
  name: string;
  frames: number;
  fps: number;
  size: { width: number; height: number };
  setup?: string;
  gif: boolean;
  query: string;
}

function parseArgs(): Args {
  const argv = process.argv.slice(2);
  const name = argv.find((arg) => !arg.startsWith('--') && !arg.includes('=')) ?? 'clip';
  const get = (flag: string): string | undefined => {
    const index = argv.indexOf(flag);
    if (index >= 0) return argv[index + 1];
    const inline = argv.find((arg) => arg.startsWith(`${flag}=`));
    return inline ? inline.slice(flag.length + 1) : undefined;
  };
  const [width, height] = (get('--size') ?? '960x540').split('x').map(Number);
  return {
    name,
    frames: Number(get('--frames') ?? 30),
    fps: Number(get('--fps') ?? 30),
    size: { width: width || 960, height: height || 540 },
    setup: get('--setup'),
    gif: argv.includes('--gif'),
    query: get('--query') ?? 'play=1&sandbox=1&seed=1&debug=1&mute=1',
  };
}

async function main(): Promise<void> {
  const args = parseArgs();
  const preview = await startPreview(Number(process.env.CLIP_PORT ?? 4197));
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: args.size, deviceScaleFactor: 1 });
  const errors = captureErrors(page);
  const dir = resolve(`.shots/${args.name}`);
  try {
    await openGame(page, preview.url, args.query);
    await waitForPlaying(page);
    if (args.setup) {
      await page.evaluate(`(async () => { ${args.setup} })()`);
      await page.waitForTimeout(120);
    }
    await mkdir(dir, { recursive: true });
    await page.evaluate(() => {
      const api = (window as unknown as { __aurelith: { pause: () => void } }).__aurelith;
      api.pause();
    });
    for (let i = 0; i < args.frames; i += 1) {
      await page.evaluate(() => {
        const api = (window as unknown as {
          __aurelith: { step: (n: number) => Promise<void> };
        }).__aurelith;
        return api.step(1);
      });
      await page.screenshot({
        path: `${dir}/frame-${String(i + 1).padStart(4, '0')}.png`,
        animations: 'disabled',
        timeout: 30_000,
      });
      if (i % 10 === 0) console.log(`  captured ${i + 1}/${args.frames}`);
    }
    console.log(`${args.frames} frames at ${args.fps} fps → ${dir}`);
    if (args.gif) {
      if (!which('ffmpeg')) {
        console.log('ffmpeg not found; skipping GIF assembly');
      } else {
        await mkdir(resolve('docs/shots'), { recursive: true });
        const gif = resolve(`docs/shots/${args.name}.gif`);
        execFileSync('ffmpeg', [
          '-y',
          '-framerate',
          String(args.fps),
          '-i',
          `${dir}/frame-%04d.png`,
          '-vf',
          'scale=640:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse',
          '-loop',
          '0',
          gif,
        ]);
        console.log(`GIF: ${gif}`);
      }
    }
    if (errors.length > 0) {
      console.error('console errors during clip:');
      for (const error of errors) console.error(`  - ${error}`);
      process.exitCode = 1;
    }
  } finally {
    await closeBrowser(browser);
    await preview.stop();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
