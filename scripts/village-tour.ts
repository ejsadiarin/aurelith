/**
 * Emberwick tour (#24): four street-level angles and an overhead, with fps and
 * draw calls per pose → docs/shots/24/<pose>.jpg.
 *
 *   npx tsx scripts/village-tour.ts   (TOUR_SHOTS=0 for numbers only, TOUR_ONLY=a,b)
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const OUT = 'docs/shots/24';
const SHOTS = process.env.TOUR_SHOTS !== '0';
const ONLY = process.env.TOUR_ONLY?.split(',');
const C = { x: 132, z: 166 };

/** name, hero (dx, dz) from the square, camera eye and look (dx, dy, dz) from the square's ground. */
export const VILLAGE_POSES: Array<{ name: string; at: [number, number]; eye: [number, number, number]; look: [number, number, number] }> = [
  { name: 'square', at: [0, 4], eye: [-14, 6, 18], look: [4, 2, -8] },
  { name: 'bridge', at: [-44, 0], eye: [-58, 7, 10], look: [-24, 2, -4] },
  { name: 'chapel', at: [16, 0], eye: [10, 5, 8], look: [28, 6, -14] },
  { name: 'windmill', at: [20, 20], eye: [8, 5, 10], look: [30, 6, 32] },
  { name: 'tower', at: [-20, -18], eye: [-12, 5, -8], look: [-34, 9, -32] },
  { name: 'overhead', at: [0, 0], eye: [10, 78, 46], look: [0, 0, -4] },
];

async function main(): Promise<void> {
  if (SHOTS) mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.TOUR_PORT ?? 4196));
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
    const y0 = await debug<number>(page, `__a.terrain.heightAt(${C.x}, ${C.z})`);
    for (const pose of VILLAGE_POSES) {
      if (ONLY && !ONLY.includes(pose.name)) continue;
      const x = C.x + pose.at[0];
      const z = C.z + pose.at[1];
      await debug(page, `__a.teleport(${x}, ${z})`);
      await debug(page, `__a.camera({ x: ${C.x + pose.eye[0]}, y: ${y0 + pose.eye[1]}, z: ${C.z + pose.eye[2]} }, { x: ${C.x + pose.look[0]}, y: ${y0 + pose.look[1]}, z: ${C.z + pose.look[2]} })`);
      await page.waitForTimeout(2600);
      const s = await debug<{ fps: number; p50: number; drawCalls: number; triangles: number }>(page, '__a.state()');
      if (SHOTS) {
        const png = await page.screenshot({ type: 'png' });
        await sharp(png).resize(1152).jpeg({ quality: 78, mozjpeg: true }).toFile(`${OUT}/${pose.name}.jpg`);
      }
      rows.push(`${pose.name.padEnd(10)} ${s.fps.toFixed(0).padStart(4)} fps ${s.p50.toFixed(2).padStart(6)} ms · draws ${String(s.drawCalls).padStart(4)} · tris ${(s.triangles / 1e6).toFixed(2)}M`);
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
  console.log('[emberwick] 1440×900, High, fps cap off');
  for (const row of rows) console.log(row);
  console.log(failed ? 'TOUR FAIL' : 'TOUR DONE');
  process.exit(failed ? 1 : 0);
}

if (process.argv[1]?.endsWith('village-tour.ts')) void main();
