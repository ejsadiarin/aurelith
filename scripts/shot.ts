/**
 * Deterministic screenshot capture (#2).
 *
 *   npm run shot -- hud-default
 *   npm run shot -- cleave -- --setup "__aurelith.cast('cleave')" --frames 42
 *   npm run shot -- boss -- --url http://100.94.168.122:4180 --size 1440x900
 *
 * Saves a JPEG under docs/shots/<name>.jpg (or --out). Pauses the game loop and
 * advances exactly --frames frames before the capture.
 */
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { launchChromium, closeBrowser, captureErrors, openGame, startPreview, waitForPlaying } from './lib/harness';

interface Args {
  name: string;
  url?: string;
  setup?: string;
  frames: number;
  size: { width: number; height: number };
  out?: string;
  query: string;
}

function parseArgs(): Args {
  const argv = process.argv.slice(2);
  const name = argv.find((arg) => !arg.startsWith('--') && !arg.includes('=')) ?? 'shot';
  const get = (flag: string): string | undefined => {
    const index = argv.indexOf(flag);
    if (index >= 0) return argv[index + 1];
    const inline = argv.find((arg) => arg.startsWith(`${flag}=`));
    return inline ? inline.slice(flag.length + 1) : undefined;
  };
  const sizeRaw = get('--size') ?? '1280x720';
  const [width, height] = sizeRaw.split('x').map((value) => Number(value));
  return {
    name,
    url: get('--url'),
    setup: get('--setup'),
    frames: Number(get('--frames') ?? 30),
    size: { width: width || 1280, height: height || 720 },
    out: get('--out'),
    query: get('--query') ?? 'play=1&sandbox=1&seed=1&debug=1&mute=1',
  };
}

async function main(): Promise<void> {
  const args = parseArgs();
  const preview = args.url ? null : await startPreview(Number(process.env.SHOT_PORT ?? 4198));
  const baseUrl = args.url ?? preview!.url;
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: args.size, deviceScaleFactor: 1 });
  const errors = captureErrors(page);
  try {
    await openGame(page, baseUrl, args.query);
    await waitForPlaying(page);
    if (args.setup) {
      await page.evaluate(`(async () => { ${args.setup} })()`);
      await page.waitForTimeout(120);
    }
    await page.evaluate(() => {
      const api = (window as unknown as { __aurelith: { pause: () => void } }).__aurelith;
      api.pause();
    });
    await page.evaluate((frames) => {
      const api = (window as unknown as {
        __aurelith: { step: (n: number) => Promise<void> };
      }).__aurelith;
      return api.step(frames);
    }, args.frames);
    const out = resolve(args.out ?? `docs/shots/${args.name}.jpg`);
    await mkdir(dirname(out), { recursive: true });
    const started = Date.now();
    await page.screenshot({
      path: out,
      type: 'jpeg',
      quality: 84,
      animations: 'disabled',
      timeout: 60_000,
    });
    const { stat } = await import('node:fs/promises');
    const info = await stat(out);
    console.log(
      `${out} · ${args.size.width}x${args.size.height} · ${(info.size / 1024).toFixed(0)} KB · ${Date.now() - started} ms`,
    );
    if (info.size < 8000) throw new Error('screenshot looks black or empty (< 8 KB)');
    if (errors.length > 0) {
      console.error('console errors during capture:');
      for (const error of errors) console.error(`  - ${error}`);
      process.exitCode = 1;
    }
  } finally {
    await closeBrowser(browser);
    if (preview) await preview.stop();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
