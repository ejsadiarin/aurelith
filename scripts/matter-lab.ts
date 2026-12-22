/**
 * Look at the matter kit (#78) in the Training Grounds, frame by frame.
 *
 *   npx tsx scripts/matter-lab.ts <name> "<js using m, P, y>" [--frames 4,12,24,48] [--eye dx,dy,dz] [--look dx,dy,dz] [--cast]
 *
 * `m` is the matter kit, `P` the point 9 m ahead of the hero (x, z), `y` its
 * height, `a` the debug API. Writes one strip to .shots/matter/<name>.jpg.
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const argv = process.argv.slice(2);
const flag = (name: string, fallback: string): string => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const nums = (s: string): number[] => s.split(',').map(Number);
/** Several looks in one browser: name js name js … */
const pairs: Array<[string, string]> = [];
const plain = argv.filter((x, i) => !x.startsWith('--') && !(argv[i - 1] ?? '').startsWith('--'));
for (let i = 0; i + 1 < plain.length; i += 2) pairs.push([plain[i], plain[i + 1]]);
const frames = nums(flag('frames', '4,12,24,48'));
const eye = nums(flag('eye', '7,3.2,8'));
const look = nums(flag('look', '0,1.4,0'));
const cols = Number(flag('cols', '2'));

const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.LAB_PORT ?? 4340));
const browser = await launchChromium(false);
try {
  mkdirSync('.shots/matter', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  await openGame(page, process.env.SMOKE_URL ?? preview!.url, `play=1&training=1&seed=3&debug=1&mute=1&${flag('query', '')}`);
  await waitForPlaying(page, { timeout: 120_000 });
  await page.addStyleTag({ content: 'body > *:not(#game-root), #game-root > *:not(canvas) { visibility: hidden !important; } canvas { visibility: visible !important; }' });
  await debug(page, "(() => { __a.settings.set('graphics.fpsCap', 0); __a.settings.preset('high'); __a.training.toggle('noCooldowns', true); __a.training.toggle('infiniteFocus', true); __a.pause(); })()");
  for (const [name, js] of pairs) {
    await debug(page, '(() => { __a.training.reset(); __a.vfx.clear(); __a.vfx.matter.clear(); __a.teleport(0, 12); __a.step(4); })()');
    const P = await debug<{ x: number; z: number; y: number }>(page, '(() => { const p = __a.state().player.pos; const x = p.x, z = p.z - 9; return { x, z, y: __a.terrain.heightAt(x, z) }; })()');
    const v = (d: number[]): string => `{ x: ${P.x + d[0]}, y: ${P.y + d[1]}, z: ${P.z + d[2]} }`;
    await debug(page, `__a.camera(${v(eye)}, ${v(look)})`);
    await debug(page, '__a.step(2)');
    await debug(page, `(() => { const a = __a, m = __a.vfx.matter, P = { x: ${P.x}, z: ${P.z} }, y = ${P.y}; ${js}; })()`);
    const shots: Buffer[] = [];
    let at = 0;
    for (const f of frames) {
      await debug(page, `__a.step(${f - at})`);
      at = f;
      shots.push(await sharp(await page.screenshot({ type: 'png' })).resize(cols === 1 ? 1280 : 800).toBuffer());
    }
    const w = cols === 1 ? 1280 : 800;
    const h = Math.round((w * 720) / 1280);
    await sharp({ create: { width: w * cols, height: h * Math.ceil(shots.length / cols), channels: 3, background: '#000' } })
      .composite(shots.map((input, i) => ({ input, left: (i % cols) * w, top: Math.floor(i / cols) * h })))
      .jpeg({ quality: 88 })
      .toFile(`.shots/matter/${name}.jpg`);
    console.log(`.shots/matter/${name}.jpg`);
  }
  if (errors.length) console.log('ERRORS', errors.slice(0, 4).join('\n').slice(0, 1500));
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
process.exit(0);
