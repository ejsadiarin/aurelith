/**
 * World tour (#20), production preview, GPU, 1440×900, High preset:
 * ten fixed camera poses, the five original viewpoints and one per outer
 * region, each shot and timed (fps, p50, draw calls, triangles).
 *
 *   TOUR_TAG=after npm run world:tour      # → docs/shots/20/<pose>-<tag>.jpg
 *   TOUR_SHOTS=0 npm run world:tour         # timings only
 *   TOUR_ONLY=glasswater,whisperwood npm run world:tour
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const OUT = 'docs/shots/20';
const TAG = process.env.TOUR_TAG ?? 'after';
const SHOTS = process.env.TOUR_SHOTS !== '0';
const ONLY = process.env.TOUR_ONLY?.split(',');

/** name, hero (x, z), camera eye offset from the hero's ground, look offset. */
export const TOUR: Array<{ name: string; at: [number, number]; eye: [number, number, number]; look: [number, number, number] }> = [
  { name: 'start', at: [0, 14], eye: [7, 4.2, 11], look: [-2, 1.6, -8] },
  { name: 'verdant-shrine', at: [-20, 20], eye: [3, 3.6, 8], look: [-6, 2.2, -8] },
  { name: 'tide-shrine', at: [26, 4], eye: [-2, 3.4, 9], look: [8, 2.4, -10] },
  { name: 'sun-shrine', at: [-10, -32], eye: [5, 3.8, 8], look: [-6, 2.6, -10] },
  { name: 'crownless-arch', at: [4, -50], eye: [6, 4, 10], look: [-3, 7, -17] },
  { name: 'whisperwood', at: [-794, 56], eye: [10, 16, 18], look: [-10, 3, -12] },
  { name: 'glasswater', at: [-70, -546], eye: [6, 6, 8], look: [-2, 0, -40] },
  { name: 'pale-steppe', at: [720, -688], eye: [-8, 5, 9], look: [14, 2, -12] },
  { name: 'emberwick', at: [656, 189], eye: [-8, 6, 10], look: [16, 1, 6] },
  { name: 'sundered-spires', at: [9, 96], eye: [-4, 5, 12], look: [2, 6, -14] },
];

async function main(): Promise<void> {
  if (SHOTS) mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.TOUR_PORT ?? 4197));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = captureErrors(page);
  const rows: string[] = [];
  let failed = false;
  try {
    await openGame(page, url, 'play=1&seed=5&debug=1&mute=1');
    await waitForPlaying(page, { timeout: 180_000 });
    await page.mouse.move(720, 60);
    await debug(page, "__a.settings.set('graphics.fpsCap', 0)");
    await debug(page, "__a.settings.preset('high')");
    for (const pose of TOUR) {
      if (ONLY && !ONLY.includes(pose.name)) continue;
      const [x, z] = pose.at;
      await debug(page, `__a.teleport(${x}, ${z})`);
      const y = await debug<number>(page, `__a.terrain.heightAt(${x}, ${z})`);
      await debug(page, `__a.camera({ x: ${x + pose.eye[0]}, y: ${y + pose.eye[1]}, z: ${z + pose.eye[2]} }, { x: ${x + pose.look[0]}, y: ${y + pose.look[1]}, z: ${z + pose.look[2]} })`);
      await page.waitForTimeout(2600);
      const s = await debug<{ fps: number; p50: number; drawCalls: number; triangles: number }>(page, '__a.state()');
      if (SHOTS) {
        const png = await page.screenshot({ type: 'png' });
        await sharp(png).resize(1152).jpeg({ quality: 78, mozjpeg: true }).toFile(`${OUT}/${pose.name}-${TAG}.jpg`);
      }
      rows.push(
        `${pose.name.padEnd(18)} ${s.fps.toFixed(0).padStart(4)} fps ${s.p50.toFixed(2).padStart(6)} ms · draws ${String(s.drawCalls).padStart(4)} · tris ${(s.triangles / 1e6).toFixed(2)}M`,
      );
    }
  } catch (error) {
    failed = true;
    console.error(error);
  } finally {
    if (errors.length > 0) {
      failed = true;
      console.log(`FAIL console errors: ${errors.slice(0, 3).join(' | ')}`);
    }
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(`[${TAG}] 1440×900, High, fps cap off`);
  for (const row of rows) console.log(row);
  console.log(failed ? 'TOUR FAIL' : 'TOUR DONE');
  process.exit(failed ? 1 : 0);
}

if (process.argv[1]?.endsWith('world-tour.ts')) void main();
