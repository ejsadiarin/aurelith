/**
 * Climbing onto formations (#53), production preview, real keys at a fixed
 * 60 Hz step:
 *  - Training Grounds: from the slab's lower south ledge, W walks up the
 *    terraces and Space jumps (and mantles) each riser until the hero stands
 *    on the crown; then 3 s standing still on top, drift < 5 cm
 *  - flight (F, Space to rise, W across, F to land) touches down on the
 *    slab top, not the floor under it, and stands there 3 s
 *  - a cut slab (#23) is still standable: Cleave the top off, land on the stump
 *  - valley: flight lands on a voxel spire's crown and the hero stands there
 *  Shot → docs/shots/53/slab-top.jpg
 *
 *   npm run climb:check     # previews dist/ (run `npm run build` first)
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import type { Page } from '@playwright/test';
import { closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { wield } from './lib/wield';

interface Frame {
  x: number;
  y: number;
  z: number;
  airborne: boolean;
  flying: boolean;
  mantling: boolean;
}

const OUT = 'docs/shots/53';
const SHOTS = process.env.CLIMB_SHOTS !== '0';
const TRACE = process.env.CLIMB_TRACE === '1';

async function main(): Promise<void> {
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.CLIMB_PORT ?? 4198));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = captureErrors(page);
  let failed = false;
  const fail = (message: string): void => {
    failed = true;
    console.log(`FAIL ${message}`);
  };
  const ok = (message: string): void => console.log(`ok   ${message}`);
  const frame = (): Promise<Frame> =>
    debug<Frame>(
      page,
      `(async () => { await __a.step(1, { render: false }); const s = __a.state(); const p = s.player.pos;
        return { x: p.x, y: p.y, z: p.z, airborne: s.locomotion.airborne, flying: s.locomotion.flying, mantling: s.locomotion.mantling }; })()`,
    );
  const steps = (n: number): Promise<unknown> => debug(page, `__a.step(${n}, { render: false })`);
  const top = (x: number, z: number): Promise<number | null> => debug<number | null>(page, `__a.voxels.top(${x}, ${z})`);

  /** Stand still 3 s: max horizontal and vertical drift, and whether the hero ever left the ground. */
  const stand = async (): Promise<{ drift: number; dy: number; fell: boolean; y: number }> =>
    debug(
      page,
      `(async () => {
        await __a.step(20, { render: false });
        const p0 = { ...__a.state().player.pos };
        let drift = 0, dy = 0, fell = false;
        for (let i = 0; i < 180; i++) {
          await __a.step(1, { render: false });
          const s = __a.state();
          const p = s.player.pos;
          drift = Math.max(drift, Math.hypot(p.x - p0.x, p.z - p0.z));
          dy = Math.max(dy, Math.abs(p.y - p0.y));
          if (s.locomotion.airborne || s.locomotion.flying) fell = true;
        }
        return { drift, dy, fell, y: __a.state().player.pos.y };
      })()`,
    );

  /**
   * Fly from the hero's spot to (x, z) with real keys and land: F takes off,
   * Space climbs to `altitude`, W (camera yaw 0 faces −z) crosses, F lands.
   */
  /**
   * Fly along one axis to `target` with the movement keys (camera yaw 0: W is
   * −z, D is +x), letting go when the coast (10.5 m/s² without input) would
   * stop the flight there, then wait for it to settle.
   */
  const glide = async (from: Frame, axis: 'x' | 'z', target: number): Promise<Frame> => {
    let f = from;
    const sign = Math.sign(target - f[axis]);
    if (Math.abs(target - f[axis]) < 0.5) return f;
    const key = axis === 'x' ? (sign > 0 ? 'KeyD' : 'KeyA') : sign > 0 ? 'KeyS' : 'KeyW';
    await page.keyboard.down(key);
    for (let i = 0; i < 600; i++) {
      const prev = f;
      f = await frame();
      const v = (f[axis] - prev[axis]) * 60 * sign;
      if ((target - f[axis]) * sign <= (v * v) / 21 + 0.3) break;
    }
    await page.keyboard.up(key);
    for (let i = 0; i < 240; i++) {
      const prev = f;
      f = await frame();
      if (TRACE && i % 10 === 0) console.log('coast', f);
      if (Math.hypot(f.x - prev.x, f.z - prev.z) < 0.004) break;
    }
    return f;
  };

  const flyAndLand = async (x: number, z: number, altitude: number): Promise<Frame> => {
    await tap(page, 'KeyO');
    await page.keyboard.down('Space');
    let f = await frame();
    for (let i = 0; i < 400 && f.y < altitude; i++) f = await frame();
    await page.keyboard.up('Space');
    f = await glide(f, 'x', x);
    f = await glide(f, 'z', z);
    await tap(page, 'KeyO');
    for (let i = 0; i < 600 && f.flying; i++) {
      f = await frame();
      if (TRACE && i % 5 === 0) console.log('land', f);
    }
    return f;
  };

  try {
    if (SHOTS) mkdirSync(OUT, { recursive: true });
    await openGame(page, url, 'play=1&training=1&seed=5&debug=1&mute=1');
    await waitForPlaying(page, { timeout: 180_000 });
    await page.mouse.move(480, 40);
    await debug(page, '__a.training.toggle("godMode", true)');
    await debug(page, '__a.voxels.ready()');
    await debug(page, '__a.pause()');

    // ---- 1. Walk + jump up the slab's terraces onto the crown ----------------------------
    const crown = (await top(0, -37)) ?? 0;
    // The slab's fresh colliders answer queries only after a physics step.
    await steps(8);
    await debug(page, '__a.voxels.ready()');
    await debug(page, '__a.teleport(0, -31.4, 30)');
    await steps(10);
    let f = await frame();
    const startY = f.y;
    let jumps = 0;
    let mantles = 0;
    let wasMantling = false;
    let stuck = 0;
    let lastZ = f.z;
    await page.keyboard.down('KeyW');
    for (let i = 0; i < 900; i++) {
      f = await frame();
      if (f.mantling && !wasMantling) mantles++;
      wasMantling = f.mantling;
      stuck = !f.airborne && !f.mantling && Math.abs(f.z - lastZ) < 0.01 ? stuck + 1 : 0;
      lastZ = f.z;
      if (stuck >= 6) {
        // Up against a riser: jump (held, a full-height jump).
        await page.keyboard.down('Space');
        for (let k = 0; k < 24; k++) {
          f = await frame();
          if (f.mantling && !wasMantling) mantles++;
          wasMantling = f.mantling;
        }
        await page.keyboard.up('Space');
        jumps++;
        stuck = 0;
      }
      if (f.z < -36.5 && !f.airborne && !f.mantling && f.y > crown - 0.8) break;
    }
    await page.keyboard.up('KeyW');
    const onTop = f.z < -36 && f.y > crown - 0.8;
    if (onTop) ok(`walked and jumped up the slab: ledge y ${startY.toFixed(2)} → crown y ${f.y.toFixed(2)} (voxel top ${crown.toFixed(2)}) with ${jumps} jump(s), ${mantles} mantle(s)`);
    else fail(`climb stopped at (${f.x.toFixed(2)}, ${f.y.toFixed(2)}, ${f.z.toFixed(2)}) after ${jumps} jumps, ${mantles} mantles (crown ${crown.toFixed(2)})`);
    if (mantles < 1) fail('no ledge mantle on the 1.6 m terrace risers');
    let s = await stand();
    if (onTop && !s.fell && s.drift < 0.05 && s.dy < 0.05) ok(`stood 3 s on the slab top: drift ${(s.drift * 100).toFixed(1)} cm, Δy ${(s.dy * 100).toFixed(1)} cm, y ${s.y.toFixed(2)}`);
    else fail(`standing on top: fell ${s.fell}, drift ${(s.drift * 100).toFixed(1)} cm, Δy ${(s.dy * 100).toFixed(1)} cm, y ${s.y.toFixed(2)}`);
    if (SHOTS) {
      await debug(page, `(async () => { const p = __a.state().player.pos; __a.camera({ x: p.x + 7, y: p.y + 3.5, z: p.z + 9 }, { x: p.x, y: p.y + 0.6, z: p.z }); await __a.step(3); })()`);
      await sharp(await page.screenshot({ type: 'png' })).jpeg({ quality: 74, mozjpeg: true }).toFile(`${OUT}/slab-top.jpg`);
      await debug(page, '__a.clearCamera()');
    }

    // ---- 2. Flight lands on the slab top ----------------------------------------------------
    await debug(page, '__a.teleport(-3, -18)');
    await steps(20);
    const target = { x: -3, z: -36 };
    f = await flyAndLand(target.x, target.z, crown + 8);
    const below = (await top(f.x, f.z)) ?? -Infinity;
    if (!f.flying && f.y > crown - 3 && Math.abs(f.y - below) < 0.6) ok(`flight landed on the slab top at (${f.x.toFixed(1)}, ${f.y.toFixed(2)}, ${f.z.toFixed(1)}), voxel top ${below.toFixed(2)}`);
    else fail(`flight landing: flying ${f.flying} at (${f.x.toFixed(1)}, ${f.y.toFixed(2)}, ${f.z.toFixed(1)}), top ${below.toFixed(2)}`);
    s = await stand();
    if (!s.fell && s.drift < 0.05 && s.dy < 0.05 && s.y > crown - 3) ok(`stood 3 s after touching down: drift ${(s.drift * 100).toFixed(1)} cm, Δy ${(s.dy * 100).toFixed(1)} cm`);
    else fail(`after flight landing: fell ${s.fell}, drift ${(s.drift * 100).toFixed(1)} cm, y ${s.y.toFixed(2)}`);

    // ---- 3. A cut slab stays standable ------------------------------------------------------
    await debug(page, '__a.teleport(0, -16)');
    await steps(10);
    await wield(page, 'cleave');
    await debug(page, `__a.cast('cleave', { charge: 1, path: [{ x: -20, z: -31.5 }, { x: 20, z: -31.5 }] })`);
    await steps(300);
    await debug(page, '__a.voxels.ready()');
    await steps(300);
    // Stand on the cut face itself: the column nearest the middle whose ground is the voxel stump
    // (the severed top may still lie across part of it).
    const spot = await debug<{ x: number; z: number; top: number } | null>(
      page,
      `(() => {
        let best = null;
        for (let x = -9; x <= 9; x += 1.5) for (let z = -40.5; z <= -33; z += 1.5) {
          const t = __a.voxels.top(x, z);
          if (t === null) continue;
          const hit = __a.physics.raycast({ x, y: t + 40, z }, { x: 0, y: -1, z: 0 }, 60);
          if (!hit || Math.abs(hit[1] - t) > 0.25) continue;
          const d = Math.hypot(x, z + 37);
          if (!best || d < best.d) best = { x, z, top: t, d };
        }
        return best;
      })()`,
    );
    const stump = spot?.top ?? crown;
    if (spot) await debug(page, `__a.teleport(${spot.x}, ${spot.z}, ${stump + 1})`);
    s = await stand();
    if (spot && stump < crown - 4 && !s.fell && s.drift < 0.05 && Math.abs(s.y - stump) < 0.6) ok(`cut slab: stood 3 s on the stump at y ${s.y.toFixed(2)} (crown ${crown.toFixed(1)} → cut ${stump.toFixed(1)}), drift ${(s.drift * 100).toFixed(1)} cm`);
    else fail(`cut slab: stump ${stump.toFixed(2)} (crown ${crown.toFixed(2)}), fell ${s.fell}, drift ${(s.drift * 100).toFixed(1)} cm, y ${s.y.toFixed(2)}`);

    // ---- 4. Valley: flight lands on a spire crown -------------------------------------------
    await debug(page, `(async () => { __a.start({ classId: 'mage', sandbox: true }); await __a.voxels.ready(); })()`);
    await debug(page, '__a.pause()');
    const spires = await debug<Array<{ id: string; bounds: number[] }>>(page, '__a.voxels.info()');
    const spire = spires[0];
    const sx = (spire.bounds[0] + spire.bounds[3]) / 2;
    const sz = (spire.bounds[2] + spire.bounds[5]) / 2;
    const spireTop = (await top(sx, sz)) ?? 0;
    // Start due south of it so W (−z) carries the flight over the crown.
    await debug(page, `__a.teleport(${sx}, ${sz + 26})`);
    await steps(30);
    f = await flyAndLand(sx, sz, spireTop + 8);
    const spireBelow = (await top(f.x, f.z)) ?? -Infinity;
    if (!f.flying && f.y > spireTop - 4 && Math.abs(f.y - spireBelow) < 0.6) ok(`flight landed on ${spire.id}'s crown at y ${f.y.toFixed(2)} (crown ${spireTop.toFixed(1)}, ${(f.y - (await debug<number>(page, `__a.terrain.heightAt(${f.x}, ${f.z})`))).toFixed(1)} m over the terrain)`);
    else fail(`spire landing (${spire.id} at ${sx.toFixed(1)}, ${sz.toFixed(1)}): flying ${f.flying} at (${f.x.toFixed(1)}, ${f.y.toFixed(2)}, ${f.z.toFixed(1)}), top ${spireBelow.toFixed(2)} (crown ${spireTop.toFixed(2)})`);
    s = await stand();
    if (!s.fell && s.drift < 0.05 && s.dy < 0.05 && s.y > spireTop - 4) ok(`stood 3 s on the spire: drift ${(s.drift * 100).toFixed(1)} cm, Δy ${(s.dy * 100).toFixed(1)} cm`);
    else fail(`on the spire: fell ${s.fell}, drift ${(s.drift * 100).toFixed(1)} cm, Δy ${(s.dy * 100).toFixed(1)} cm, y ${s.y.toFixed(2)}`);
  } catch (error) {
    fail(error instanceof Error ? (error.stack ?? String(error)) : String(error));
  } finally {
    if (errors.length > 0) fail(`console errors: ${errors.slice(0, 3).join(' | ')}`);
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(failed ? 'CLIMB FAIL' : 'CLIMB PASS');
  process.exit(failed ? 1 : 0);
}

/** A key press held for a few fixed frames. */
async function tap(page: Page, code: string): Promise<void> {
  await page.keyboard.down(code);
  await debug(page, '__a.step(3, { render: false })');
  await page.keyboard.up(code);
  await debug(page, '__a.step(1, { render: false })');
}

void main();
