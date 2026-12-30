/**
 * The screen-drawn Cleave's slash: two real-mouse strokes crossing as an X
 * over the Training slab, shot through the sweep, the tip star and the fade.
 *
 *   npx tsx scripts/slash-shots.ts      # previews dist/ (npm run build first), GPU
 *
 * Shots → docs/shots/cleave-slash/. Asserts each stroke cut and showed a slash.
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { wield } from './lib/wield';

const OUT = 'docs/shots/cleave-slash';
interface Stroke { cuts: number; slash?: { depth: number; active: number } }

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.SLASH_PORT ?? 4197));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  let failed = false;
  const fail = (message: string): void => {
    failed = true;
    console.log(`FAIL ${message}`);
  };
  const shot = async (name: string): Promise<void> => {
    const png = await page.screenshot({ type: 'png' });
    await sharp(png).resize(1024).jpeg({ quality: 78, mozjpeg: true }).toFile(`${OUT}/${name}.jpg`);
  };
  try {
    await openGame(page, url, 'play=1&training=1&seed=5&debug=1&mute=1');
    await waitForPlaying(page, { timeout: 180_000 });
    await page.mouse.move(640, 60);
    await debug(page, '__a.training.toggle("godMode", true)');
    await debug(page, '__a.training.toggle("noCooldowns", true)');
    await debug(page, '__a.training.toggle("infiniteFocus", true)');
    await debug(page, '__a.voxels.ready()');
    await debug(page, '__a.teleport(0, -14)');
    await page.waitForTimeout(800);
    // Slow time so the first slash still glows when the second lands (an X),
    // as it does when a player strokes twice in quick succession.
    await debug(page, '__a.setTimeScale(0.3)');
    const strokes: Array<[number, number, number, number]> = [
      [430, 170, 870, 560],
      [880, 190, 400, 540],
    ];
    for (let n = 0; n < strokes.length; n++) {
      const [x0, y0, x1, y1] = strokes[n];
      await wield(page, 'cleave');
      // (Cleave is an Ultimate since #106: T, with a full gauge.)
      await debug(page, "(() => { __a.aim.free(true); __a.ultimate.set('cleave'); __a.ultimate.fill(); })()");
      await page.keyboard.press('KeyT');
      await page.waitForTimeout(150);
      await page.mouse.move(x0, y0);
      await page.mouse.down();
      for (let i = 1; i <= 24; i++) await page.mouse.move(x0 + ((x1 - x0) * i) / 24, y0 + ((y1 - y0) * i) / 24);
      if (n === 0) await shot('drawing');
      await page.mouse.up();
      // The cut lands on the art's release marker; poll until the slash shows.
      let stroke: Stroke | null = null;
      for (let i = 0; i < 60; i++) {
        stroke = await debug<Stroke | null>(page, '__a.aim.cleave()');
        if (stroke?.slash) break;
        await page.waitForTimeout(16);
      }
      if (!stroke?.slash) fail(`stroke ${n + 1}: no slash`);
      else console.log(`ok   stroke ${n + 1}: slash at ${stroke.slash.depth.toFixed(1)} m, ${stroke.cuts} cut(s)`);
      if (n === 0) {
        await shot('sweep');
        await page.waitForTimeout(300);
        await shot('star');
      } else {
        await page.waitForTimeout(250);
        await shot('cross');
        await page.waitForTimeout(900);
        await shot('fade');
      }
      // The next stroke starts while this one still glows (an X).
      if (n === 0) await page.waitForTimeout(40);
    }
    await page.waitForTimeout(800);
    if (errors.length) fail(`console errors: ${errors.slice(0, 3).join(' | ')}`);
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(failed ? 'SLASH FAIL' : 'SLASH PASS');
  process.exit(failed ? 1 : 0);
}

void main();
