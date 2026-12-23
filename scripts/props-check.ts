/**
 * Blender props (#74), production preview, GPU, sandbox:
 *  - Emberwick's crates wear the Blender model (424 triangles each, one or two stacked)
 *  - one blocks the hero's walk, a plane cut leaves pieces, a Starfall shatters another
 *  - Restore stands the same model back up
 *  - with crate.glb missing the game boots on the procedural crate
 *  - draw calls and fps from one pose, model against stand-in
 *  Shots → docs/shots/74/
 *
 *   npm run props:check     # previews dist/ (run `npm run build` first)
 */
import { mkdirSync } from 'node:fs';
import type { Browser, Page } from '@playwright/test';
import sharp from 'sharp';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

interface Prop { kind: string; x: number; z: number; alive: boolean; triangles: number }

const OUT = 'docs/shots/74';
const MODEL = 424;
let failed = false;
const check = (good: boolean, message: string): void => {
  if (!good) failed = true;
  console.log(`${good ? 'ok  ' : 'FAIL'} ${message}`);
};

const crates = async (page: Page): Promise<Prop[]> => (await debug<Prop[]>(page, '__a.village.props()')).filter((p) => p.kind === 'crate');

async function enter(browser: Browser, url: string, block: boolean): Promise<{ page: Page; errors: string[] }> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  if (block) await page.route('**/props/*.glb', (route) => route.fulfill({ status: 404 }));
  const errors = captureErrors(page);
  await openGame(page, url, 'play=1&sandbox=1&lasting=1&seed=5&debug=1&mute=1');
  await waitForPlaying(page, { timeout: 180_000 });
  await page.mouse.move(640, 40);
  return { page, errors };
}

/** Frame one crate from the square's side and hold still. */
async function pose(page: Page, p: Prop): Promise<void> {
  await debug(page, `__a.teleport(${p.x + 1.9}, ${p.z + 0.6})`);
  const y = await debug<number>(page, `__a.terrain.heightAt(${p.x}, ${p.z})`);
  await debug(page, `__a.camera({ x: ${p.x - 1.6}, y: ${y + 2}, z: ${p.z + 3.4} }, { x: ${p.x + 0.4}, y: ${y + 0.7}, z: ${p.z} })`);
  await page.waitForTimeout(2500);
}

async function shot(page: Page, name: string): Promise<void> {
  const png = await page.screenshot({ type: 'png' });
  await sharp(png).resize(1152).jpeg({ quality: 80, mozjpeg: true }).toFile(`${OUT}/${name}.jpg`);
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.PROPS_PORT ?? 4194));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const frame = (page: Page): Promise<{ fps: number; drawCalls: number }> => debug(page, '__a.state()');
  try {
    const { page, errors } = await enter(browser, url, false);
    const all = await crates(page);
    check(all.length === 4 && all.every((c) => c.triangles % MODEL === 0), `${all.length} crates wear the Blender model (${all.map((c) => c.triangles).join(', ')} triangles)`);
    const target = all[0];
    await pose(page, target);
    const model = await frame(page);
    await shot(page, 'crate-blender');

    // Walk straight at it: the hero must stop at its side.
    await debug(page, '__a.pause()');
    await debug(page, `__a.teleport(${target.x + 2.5}, ${target.z})`);
    await debug(page, `__a.physics.walkTo(${target.x - 3}, ${target.z})`);
    let nearest = Infinity;
    for (let i = 0; i < 24; i++) {
      await debug(page, '__a.step(5, { render: false })');
      const p = await debug<{ x: number; z: number }>(page, '(() => { const p = __a.state().player.pos; return { x: p.x, z: p.z }; })()');
      nearest = Math.min(nearest, Math.hypot(p.x - target.x, p.z - target.z));
    }
    check(nearest > 0.6 && nearest < 1.6, `it blocks the way: walking at it, the hero gets no closer than ${nearest.toFixed(2)} m to its centre`);

    // A slanted cut, then a blast on another crate.
    const cut = await debug<boolean>(page, `__a.slices.plane(${target.x}, ${target.z}, { x: 0.35, y: 1, z: 0.2 })`);
    await debug(page, '__a.step(20)');
    const pieces = await debug<{ pieces: number }>(page, '__a.slices.stats()');
    check(cut && pieces.pieces > 0 && !(await crates(page))[0].alive, `a plane cut leaves ${pieces.pieces} pieces`);
    await debug(page, `__a.teleport(${target.x + 6}, ${target.z + 5})`);
    await debug(page, '__a.step(20)');
    await shot(page, 'crate-cut');
    await debug(page, '__a.resume()');

    const other = all[1];
    await debug(page, `__a.teleport(${other.x + 7}, ${other.z + 5})`);
    await debug(page, `__a.cast('starfall', { target: { x: ${other.x}, z: ${other.z} }, charge: 0.3 })`);
    await page.waitForTimeout(2500);
    check(!(await crates(page))[1].alive, 'a Starfall shatters another');

    await debug(page, '__a.village.restore()');
    const restored = await crates(page);
    check(restored.every((c) => c.alive && c.triangles % MODEL === 0), 'Restore stands every crate back up, same model');
    check(errors.length === 0, `no console errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
    await page.close();

    const bare = await enter(browser, url, true);
    const fallback = await crates(bare.page);
    check(fallback.length === 4 && fallback.every((c) => c.alive && c.triangles < 50), `without crate.glb the procedural crate stands in (${fallback.map((c) => c.triangles).join(', ')} triangles)`);
    await pose(bare.page, fallback[0]);
    const stand = await frame(bare.page);
    await shot(bare.page, 'crate-procedural');
    check(Math.abs(model.drawCalls - stand.drawCalls) <= 12, `draw calls from one pose: model ${model.drawCalls}, stand-in ${stand.drawCalls} (${model.fps.toFixed(0)} / ${stand.fps.toFixed(0)} fps)`);
  } catch (error) {
    failed = true;
    console.error(error);
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(failed ? 'PROPS FAIL' : 'PROPS PASS');
  process.exit(failed ? 1 : 0);
}

void main();
