/**
 * Lighting & post check (#19), production preview, GPU, 1440×900:
 * five fixed debug-API camera poses (start, three shrines, the Crownless
 * Arch) plus a combat pose with Hollow Purple mid-cast, shot at the High
 * preset, and the frame cost at each pose for the Medium and High presets
 * (fps cap off, vsync off on WSLg).
 *
 *   LIGHT_TAG=after npm run lighting:shots     # → docs/shots/19/<pose>-<tag>.jpg
 *   LIGHT_SHOTS=0 npm run lighting:shots        # timings only
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const OUT = 'docs/shots/19';
const TAG = process.env.LIGHT_TAG ?? 'after';
const SHOTS = process.env.LIGHT_SHOTS !== '0';

/** name, hero (x, z), eye offset (dx, dy, dz) from the hero's ground, look target offset. */
const POSES: Array<{ name: string; at: [number, number]; eye: [number, number, number]; look: [number, number, number] }> = [
  { name: 'start', at: [0, 14], eye: [7, 4.2, 11], look: [-2, 1.6, -8] },
  { name: 'verdant-shrine', at: [-20, 20], eye: [3, 3.6, 8], look: [-6, 2.2, -8] },
  { name: 'tide-shrine', at: [26, 4], eye: [-2, 3.4, 9], look: [8, 2.4, -10] },
  { name: 'sun-shrine', at: [-10, -32], eye: [5, 3.8, 8], look: [-6, 2.6, -10] },
  { name: 'crownless-arch', at: [4, -50], eye: [6, 4, 10], look: [-3, 7, -17] },
];

async function main(): Promise<void> {
  if (SHOTS) mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.LIGHT_PORT ?? 4196));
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
    if (process.env.LIGHT_TONE) await debug(page, `__a.post.toneMapping('${process.env.LIGHT_TONE}')`);
    const shot = async (name: string): Promise<void> => {
      if (!SHOTS) return;
      const png = await page.screenshot({ type: 'png' });
      await sharp(png).resize(1152).jpeg({ quality: 80, mozjpeg: true }).toFile(`${OUT}/${name}-${TAG}.jpg`);
    };
    const place = async (pose: (typeof POSES)[number]): Promise<void> => {
      const [x, z] = pose.at;
      await debug(page, `__a.teleport(${x}, ${z})`);
      const y = await debug<number>(page, `__a.terrain.heightAt(${x}, ${z})`);
      await debug(page, `__a.camera({ x: ${x + pose.eye[0]}, y: ${y + pose.eye[1]}, z: ${z + pose.eye[2]} }, { x: ${x + pose.look[0]}, y: ${y + pose.look[1]}, z: ${z + pose.look[2]} })`);
    };
    const sample = async (): Promise<{ fps: number; p50: number; draws: number }> => {
      await page.waitForTimeout(1800);
      const s = await debug<{ fps: number; p50: number; drawCalls: number }>(page, '__a.state()');
      return { fps: s.fps, p50: s.p50, draws: s.drawCalls };
    };
    for (const pose of POSES) {
      await place(pose);
      await debug(page, "__a.settings.preset('medium')");
      const medium = await sample();
      await debug(page, "__a.settings.preset('high')");
      const high = await sample();
      await shot(pose.name);
      rows.push(`${pose.name.padEnd(18)} medium ${medium.fps.toFixed(0).padStart(4)} fps ${medium.p50.toFixed(2).padStart(6)} ms · high ${high.fps.toFixed(0).padStart(4)} fps ${high.p50.toFixed(2).padStart(6)} ms · draws ${high.draws}`);
    }
    // One pose under each preset: AO, bloom quality, shadows, sun shafts and AA change visibly.
    if (SHOTS && TAG === 'after') {
      await place(POSES[1]);
      const tiles: Buffer[] = [];
      for (const preset of ['low', 'medium', 'high', 'ultra']) {
        await debug(page, `__a.settings.preset('${preset}')`);
        await page.waitForTimeout(1500);
        const png = await page.screenshot({ type: 'png' });
        tiles.push(await sharp(png).resize(720, 450).composite([{ input: Buffer.from(`<svg width="720" height="450"><rect x="12" y="410" width="${preset.length * 16 + 24}" height="30" rx="6" fill="rgba(0,0,0,0.55)"/><text x="24" y="432" font-family="sans-serif" font-size="20" fill="#fff">${preset}</text></svg>`), left: 0, top: 0 }]).toBuffer());
      }
      await sharp({ create: { width: 1440, height: 900, channels: 3, background: '#000' } })
        .composite(tiles.map((input, i) => ({ input, left: (i % 2) * 720, top: Math.floor(i / 2) * 450 })))
        .jpeg({ quality: 78, mozjpeg: true })
        .toFile(`${OUT}/presets.jpg`);
    }

    // Combat: Hollow Purple mid-cast at a golem (sandbox: every art unlocked).
    await debug(page, `(async () => { __a.start({ classId: 'mage', sandbox: true }); })()`);
    await page.waitForTimeout(2500);
    await debug(page, "__a.settings.preset('high')");
    await debug(page, '__a.teleport(0, 14)');
    await debug(page, '__a.spawnEnemy("golem", -2, -4)');
    await page.waitForTimeout(1500);
    await debug(page, '__a.camera({ x: -9, y: 4.2, z: 19 }, { x: 0, y: 2, z: 2 })');
    await debug(page, "__a.cast('purple', { target: { x: -2, z: -4 } })");
    await debug(page, '__a.pause()');
    await debug(page, `__a.step(${Number(process.env.LIGHT_PURPLE_FRAMES ?? 36)})`);
    await shot('combat-purple');
    await debug(page, '__a.resume()');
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
  console.log(`[${TAG}] 1440×900, fps cap off`);
  for (const row of rows) console.log(row);
  console.log(failed ? 'LIGHTING FAIL' : 'LIGHTING DONE');
  process.exit(failed ? 1 : 0);
}

void main();
