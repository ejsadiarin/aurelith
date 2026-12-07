/**
 * Arts never dig out the ground under the caster (production preview, GPU, Training Grounds):
 *  - Hollow Purple on open ground erases a trench in front of the hero but not under its feet;
 *  - Hollow Purple fired from the top of the Training slab bores the rock ahead, and the hero
 *    still stands on the rock it stood on (no fall, solid under the feet);
 *  - a charged Rasengan, a charged Zoltraak and a charged Moonfang aimed just in front of the
 *    hero leave its footing as it was.
 * Shots → docs/shots/66/. `FOOTING_SHOTS=0` skips them.
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

interface V {
  x: number;
  y: number;
  z: number;
}

const OUT = 'docs/shots/66';
const SHOTS = process.env.FOOTING_SHOTS !== '0';

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.FOOTING_PORT ?? 4197));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  let failed = false;
  const fail = (m: string): void => {
    failed = true;
    console.log(`FAIL ${m}`);
  };
  const ok = (m: string): void => console.log(`ok   ${m}`);
  const hero = async (): Promise<V> => (await debug<{ player: { pos: V } }>(page, '__a.state()')).player.pos;
  const height = (x: number, z: number): Promise<number> => debug<number>(page, `__a.terrain.heightAt(${x}, ${z})`);
  const solid = (x: number, y: number, z: number): Promise<boolean> => debug<boolean>(page, `__a.voxels.solid(${x}, ${y}, ${z})`);
  const shot = async (name: string, eye: number[], at: number[]): Promise<void> => {
    if (!SHOTS) return;
    await debug(page, `__a.camera({ x: ${eye[0]}, y: ${eye[1]}, z: ${eye[2]} }, { x: ${at[0]}, y: ${at[1]}, z: ${at[2]} })`);
    await page.waitForTimeout(350);
    await sharp(await page.screenshot({ type: 'png' })).resize(1024).jpeg({ quality: 74, mozjpeg: true }).toFile(`${OUT}/${name}.jpg`);
    await debug(page, '__a.clearCamera()');
  };
  // The ground under the hero's capsule: its centre and four points 0.5 m out.
  const footing = async (p: V): Promise<number[]> => {
    const out: number[] = [];
    for (const [dx, dz] of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) out.push(await height(p.x + dx, p.z + dz));
    return out;
  };
  const worstDrop = (before: number[], after: number[]): number => Math.max(...before.map((b, i) => b - after[i]));

  try {
    await openGame(page, url, 'play=1&training=1&seed=5&debug=1&mute=1');
    await waitForPlaying(page, { timeout: 180_000 });
    await page.mouse.move(640, 40);
    for (const t of ['godMode', 'noCooldowns', 'infiniteFocus']) await debug(page, `__a.training.toggle("${t}", true)`);
    await debug(page, "__a.settings.set('graphics.fpsCap', 60)");
    await debug(page, '__a.voxels.ready()');

    // ---- 1. Hollow Purple on open ground ------------------------------------------------
    await debug(page, '__a.teleport(20, 14)');
    await page.waitForTimeout(900);
    let p = await hero();
    let before = await footing(p);
    const ahead = await height(p.x + 9, p.z);
    await debug(page, `__a.cast('purple', { target: { x: ${p.x + 34}, z: ${p.z} } })`);
    await page.waitForTimeout(1800);
    let after = await footing(p);
    const dug = ahead - (await height(p.x + 9, p.z));
    let drop = worstDrop(before, after);
    const q = await hero();
    if (drop < 0.03 && dug > 0.4 && Math.abs(q.y - p.y) < 0.08) ok(`Hollow Purple on open ground: the trench is ${dug.toFixed(2)} m deep 9 m out, the hero's footing moved ${drop.toFixed(3)} m, the hero ${Math.abs(q.y - p.y).toFixed(3)} m`);
    else fail(`Purple on ground: footing dropped ${drop.toFixed(3)} m, trench ${dug.toFixed(2)} m, hero y ${p.y.toFixed(2)} → ${q.y.toFixed(2)}`);
    await shot('purple-ground', [p.x - 6, p.y + 5.5, p.z + 7], [p.x + 6, p.y, p.z]);

    // ---- 2. Hollow Purple from the top of the Training slab --------------------------------
    await debug(page, '__a.training.reset()');
    await debug(page, '__a.voxels.ready()');
    const crown = (await debug<number | null>(page, '__a.voxels.top(0, -30)')) ?? 0;
    await debug(page, `__a.teleport(0, -30, ${crown + 3})`);
    await page.waitForTimeout(1200);
    p = await hero();
    const onTop = p.y > crown - 0.5;
    await debug(page, `__a.cast('purple', { target: { x: 0, z: ${p.z - 34} } })`);
    await page.waitForTimeout(1800);
    await debug(page, '__a.voxels.ready()');
    await page.waitForTimeout(800);
    const q2 = await hero();
    const under = await solid(p.x, p.y - 0.4, p.z);
    const bored = !(await solid(p.x, p.y - 0.4, p.z - 7));
    if (onTop && under && bored && Math.abs(q2.y - p.y) < 0.15) ok(`Hollow Purple from the slab top (y ${p.y.toFixed(1)}): bored the rock 7 m ahead, rock still under the feet, the hero ${Math.abs(q2.y - p.y).toFixed(3)} m from where it stood`);
    else fail(`Purple on the slab: on top ${onTop}, rock under the feet ${under}, bored ahead ${bored}, hero y ${p.y.toFixed(2)} → ${q2.y.toFixed(2)}`);
    await shot('purple-slab', [p.x + 7, p.y + 4, p.z + 5], [p.x, p.y - 0.5, p.z - 6]);

    // ---- 3. Charged projectiles aimed just in front of the feet ---------------------------
    for (const [art, extra, aim] of [
      ['rasengan', 'charge: 1', 3.5],
      ['zoltraak', 'charge: 1', 2.5],
      ['moonfang', 'charge: 1', 8],
    ] as Array<[string, string, number]>) {
      await debug(page, '__a.training.reset()');
      await debug(page, '__a.teleport(20, 14)');
      await page.waitForTimeout(800);
      p = await hero();
      before = await footing(p);
      await debug(page, `__a.cast('${art}', { target: { x: ${p.x + aim}, z: ${p.z} }, ${extra} })`);
      await page.waitForTimeout(1800);
      after = await footing(p);
      drop = worstDrop(before, after);
      const ground = await hero();
      if (drop < 0.03 && Math.abs(ground.y - p.y) < 0.08) ok(`charged ${art} aimed ${aim} m out: the footing moved ${drop.toFixed(3)} m`);
      else fail(`charged ${art} at ${aim} m: footing dropped ${drop.toFixed(3)} m, hero y ${p.y.toFixed(2)} → ${ground.y.toFixed(2)}`);
      if (art === 'rasengan') await shot('rasengan-near', [p.x - 5, p.y + 6, p.z + 6], [p.x + 3, p.y, p.z]);
    }

    if (errors.length) fail(`console errors: ${errors.slice(0, 3).join(' | ')}`);
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(failed ? 'FOOTING FAIL' : 'FOOTING OK');
  process.exit(failed ? 1 : 0);
}

void main();
