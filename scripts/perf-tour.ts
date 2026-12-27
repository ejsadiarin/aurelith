/**
 * Perf tour (#35): boot the production preview on the real GPU at 1440×900,
 * visit fixed viewpoints and record fps, p50/p95 frame ms and draw calls.
 *
 *   npm run perf:tour                      # headed WSLg GPU by default
 *   PERF_URL=http://100.94.168.122:4180 npm run perf:tour
 *   PERF_CRATERS=200 npm run perf:tour     # also tour after a crater field
 *
 * Headed windows take focus: don't run while the owner is using the machine.
 */
import { closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

interface Sample {
  name: string;
  fps: number;
  p50: number;
  p95: number;
  drawCalls: number;
}

const VIEWPOINTS: Array<[string, number, number]> = [
  ['start', 0, 14],
  ['verdant shrine', -26, 20],
  ['tide shrine', 34, 2],
  ['sun shrine', -16, -34],
  ['ESE pass', 90, 42],
  ['emberwick', 660, 201],
  ['glasswater', -70, -532],
  ['whisperwood', -790, 56],
  ['pale steppe', 734, -704],
  ['beach', -30, 836],
  ['fallen halo', 112, 836],
  ['cloudsea peaks', -716, -731],
  ['veil edge', 1262, 330],
];

async function main(): Promise<void> {
  const width = 1440;
  const height = 900;
  const preview = process.env.PERF_URL ? null : await startPreview(4197);
  const base = process.env.PERF_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width, height } });
  const samples: Sample[] = [];
  try {
    await openGame(page, base, 'play=1&seed=5&debug=1&mute=1');
    await waitForPlaying(page, { timeout: 180_000 });
    const gpu = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      const ext = gl?.getExtension('WEBGL_debug_renderer_info');
      return ext && gl ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unknown';
    });
    console.log(`renderer: ${gpu}`);
    const tour = async (suffix: string): Promise<void> => {
      for (const [name, x, z] of VIEWPOINTS) {
        await debug(page, `__a.teleport(${x}, ${z})`);
        await page.waitForTimeout(2500); // settle: chunk builds, shader warm-up
        await page.waitForTimeout(3000); // the perf window is the last 120 frames
        const s = await debug<{ fps: number; p50: number; p95: number; drawCalls: number }>(page, '__a.state()');
        samples.push({ name: `${name}${suffix}`, fps: s.fps, p50: s.p50, p95: s.p95, drawCalls: s.drawCalls });
      }
    };
    await tour('');
    const craters = Number(process.env.PERF_CRATERS ?? 0);
    if (craters > 0) {
      await debug(
        page,
        `(() => { for (let i = 0; i < ${craters}; i++) { const a = i * 2.39996; const r = 8 + Math.sqrt(i) * 4.5; __a.damageWorld('crater', { x: Math.cos(a) * r, z: 14 + Math.sin(a) * r, radius: 3 + (i % 5), depth: 1.5 }); } })()`,
      );
      await tour(` +${craters} craters`);
    }
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(`\n${'viewpoint'.padEnd(28)} ${'fps'.padStart(6)} ${'p50 ms'.padStart(7)} ${'p95 ms'.padStart(7)} ${'draws'.padStart(6)}`);
  for (const s of samples) {
    console.log(
      `${s.name.padEnd(28)} ${s.fps.toFixed(0).padStart(6)} ${s.p50.toFixed(1).padStart(7)} ${s.p95.toFixed(1).padStart(7)} ${String(s.drawCalls).padStart(6)}`,
    );
  }
  const worst = Math.min(...samples.map((s) => s.fps));
  console.log(`\nworst ${worst.toFixed(0)} fps · budget ≥ 60 at ${width}×${height}`);
  if (!(worst >= 60)) {
    console.log('PERF FAIL');
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
