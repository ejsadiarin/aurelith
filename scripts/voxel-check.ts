/**
 * Volumetric formations check (#23), production preview, GPU:
 *  - Training Grounds: a fully charged Cleave across the 25 m slab severs its
 *    top, which slides off its cut as a rigid body and lands (clip); the cut
 *    face is planar and fresh-cut
 *  - Hollow Purple fired into the slab bores a tunnel; the hero walks through
 *    it (shot from inside)
 *  - repeated Starfalls dig ≥ 8 m into the slab (no depth clamp)
 *  - worker meshing time, main-thread edit time, edit → swap latency, voxel memory
 *  - valley: a Cleave severs a voxel spire's top; the edits survive save +
 *    reload + Continue, and a new journey restores the spires
 *  Shots + `slab-clip.webp` → docs/shots/23/
 *
 *   npm run voxel:check     # previews dist/ (run `npm run build` first)
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { wield } from './lib/wield';

interface VoxelInfo {
  id: string;
  bounds: number[];
  chunks: number;
  triangles: number;
  bytes: number;
  solid: number;
  fresh: number;
}

interface VoxelStats {
  edits: number;
  lastMainMs: number;
  maxMainMs: number;
  lastApplyMs: number;
  maxApplyMs: number;
  lastSwapMs: number;
  maxSwapMs: number;
  maxColliderFrameMs: number;
  detached: number;
  bytes: number;
  ops: number;
  worker: { jobs: number; lastMs: number; maxMs: number; inline: number };
}

interface PieceInfo {
  x: number;
  y: number;
  z: number;
  volume: number;
  anchored: boolean;
  dynamic: boolean;
}

const OUT = 'docs/shots/23';
const SHOTS = process.env.VOXEL_SHOTS !== '0';
const SLAB = { x: 0, z: -36.5 };

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.VOXEL_PORT ?? 4195));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  let failed = false;
  const fail = (message: string): void => {
    failed = true;
    console.log(`FAIL ${message}`);
  };
  const ok = (message: string): void => console.log(`ok   ${message}`);
  const view = (eye: number[], at: number[]): Promise<unknown> =>
    debug(page, `__a.camera({ x: ${eye[0]}, y: ${eye[1]}, z: ${eye[2]} }, { x: ${at[0]}, y: ${at[1]}, z: ${at[2]} })`);
  const grab = async (): Promise<Buffer> => sharp(await page.screenshot({ type: 'png' })).resize(1024).toBuffer();
  const shot = async (name: string): Promise<void> => {
    if (!SHOTS) return;
    await sharp(await grab()).jpeg({ quality: 76, mozjpeg: true }).toFile(`${OUT}/${name}.jpg`);
  };
  const ready = (): Promise<unknown> => debug(page, '__a.voxels.ready()');
  const top = (x: number, z: number): Promise<number | null> => debug<number | null>(page, `__a.voxels.top(${x}, ${z})`);
  const stats = (): Promise<VoxelStats> => debug<VoxelStats>(page, '__a.voxels.stats()');
  const applyTimes: number[] = [];
  const mainTimes: number[] = [];
  const swapTimes: number[] = [];
  const record = async (): Promise<void> => {
    const s = await stats();
    applyTimes.push(s.lastApplyMs);
    mainTimes.push(s.lastMainMs);
    swapTimes.push(s.lastSwapMs);
  };

  try {
    await openGame(page, url, 'play=1&training=1&lasting=1&seed=5&debug=1&mute=1');
    await waitForPlaying(page, { timeout: 180_000 });
    await page.mouse.move(640, 60);
    await debug(page, '__a.training.toggle("godMode", true)');
    await debug(page, '__a.training.toggle("noCooldowns", true)');
    await debug(page, "__a.settings.set('graphics.fpsCap', 60)");
    await ready();
    const slab = (await debug<VoxelInfo[]>(page, '__a.voxels.info()'))[0];
    ok(`Training slab is a voxel volume: ${slab.chunks} chunks, ${slab.triangles} triangles, ${(slab.bytes / 1e6).toFixed(2)} MB, ${slab.solid} m³ solid`);

    // ---- 0. #55: a real-mouse horizontal stroke across the slab and a tree row --------------
    {
      interface Stroke { samples: Array<{ x: number; y: number; z: number; hit: number }>; eye: { x: number; y: number; z: number }; cuts: number }
      const drawStroke = async (from: number[], to: number[]): Promise<Stroke | null> => {
        await wield(page, 'cleave');
        // (Cleave is an Ultimate since #106: T, with a full gauge.)
        await debug(page, "(() => { __a.aim.free(true); __a.ultimate.set('cleave'); __a.ultimate.fill(); })()");
        await page.keyboard.press('KeyT');
        await page.waitForTimeout(150);
        const a = await debug<{ clientX: number; clientY: number } | null>(page, `__a.aim.project(${from[0]}, ${from[1]}, ${from[2]})`);
        const b = await debug<{ clientX: number; clientY: number } | null>(page, `__a.aim.project(${to[0]}, ${to[1]}, ${to[2]})`);
        if (!a || !b) return null;
        await page.mouse.move(a.clientX, a.clientY);
        await page.mouse.down();
        for (let i = 1; i <= 24; i++) await page.mouse.move(a.clientX + ((b.clientX - a.clientX) * i) / 24, a.clientY + ((b.clientY - a.clientY) * i) / 24);
        await page.mouse.up();
        await page.waitForTimeout(3200);
        return debug<Stroke | null>(page, '__a.aim.cleave()');
      };
      await debug(page, '__a.teleport(0, -12)');
      await page.waitForTimeout(600);
      const b = slab.bounds;
      const crown0 = (await top(SLAB.x, SLAB.z)) ?? 0;
      const strokeY = 12;
      await view([3, strokeY + 2, -2], [0, strokeY, SLAB.z]);
      await page.waitForTimeout(400);
      const stroke = await drawStroke([b[0] + 4, strokeY, SLAB.z], [b[3] - 4, strokeY, SLAB.z]);
      if (!stroke || stroke.cuts < 1) fail(`#55 stroke: no cut (${stroke ? stroke.samples.length : 0} samples; hits ${stroke ? JSON.stringify(stroke.samples.filter((_, i) => i % 30 === 0).map((p) => [p.hit, +p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)])) : ''}; bounds ${b.join(',')}; eye ${JSON.stringify(stroke?.eye)})`);
      else {
        // The stroke's projected height on the face near x = 0, and the stump just inside it.
        const onRock = stroke.samples.filter((p) => p.hit === 2);
        const mid = onRock.reduce((best, p) => (Math.abs(p.x) < Math.abs(best.x) ? p : best), onRock[0]);
        await ready();
        const stump = (await top(mid.x, mid.z - 0.6)) ?? 0;
        await shot('../55/slab-stroke');
        // (#114: the Ultimate also bursts the rock along the cut, up to 4.6 m round it: the stump ends at the stroke or in that bite below it.)
        const err = mid.y - stump;
        if (err >= -0.5 && err <= 5.1 && crown0 - stump > 2) ok(`#55 real-mouse stroke across the slab: ${onRock.length}/${stroke.samples.length} samples on the rock, cut at ${stump.toFixed(2)} m against the stroke's ${mid.y.toFixed(2)} m (Δ ${err.toFixed(2)} m), crown ${crown0.toFixed(1)} m`);
        else fail(`#55 stroke: cut ${stump.toFixed(2)} m vs stroke ${mid.y.toFixed(2)} m (crown ${crown0.toFixed(1)} m)`);
      }
      await debug(page, '__a.clearCamera()');
      await debug(page, '__a.training.reset()');
      await page.waitForTimeout(1500);
      await ready();

      // A tree row in front of the hero, the slab behind it: only the trees fall.
      await debug(page, '__a.teleport(0, -6)');
      await page.waitForTimeout(400);
      const before = new Set((await debug<Array<{ id: string }>>(page, '__a.slices.sources()')).map((t) => t.id));
      await debug(page, `__a.training.prefab('trees')`);
      await page.waitForTimeout(600);
      const trees = (await debug<Array<{ id: string; x: number; z: number; height: number; standing: boolean }>>(page, '__a.slices.sources()')).filter((t) => !before.has(t.id));
      if (trees.length < 5) fail(`#55 tree row: spawned ${trees.length}`);
      else {
        trees.sort((p, q) => p.x - q.x);
        const h = (t: { x: number; z: number }): Promise<number> => debug<number>(page, `__a.terrain.heightAt(${t.x}, ${t.z})`);
        const ya = (await h(trees[0])) + 1.4;
        const yb = (await h(trees[4])) + 1.4;
        const cz = trees.reduce((n, t) => n + t.z, 0) / trees.length;
        const cx = trees.reduce((n, t) => n + t.x, 0) / trees.length;
        await view([cx, ya + 7, cz + 12], [cx, ya, cz]);
        await page.waitForTimeout(400);
        const solid0 = (await debug<VoxelInfo[]>(page, '__a.voxels.info()'))[0].solid;
        const st = await drawStroke([trees[0].x - 1.2, ya, trees[0].z], [trees[4].x + 1.2, yb, trees[4].z]);
        const after = await debug<Array<{ id: string; standing: boolean }>>(page, '__a.slices.sources()');
        const felled = trees.filter((t) => !after.find((a) => a.id === t.id)?.standing).length;
        const solid1 = (await debug<VoxelInfo[]>(page, '__a.voxels.info()'))[0].solid;
        await shot('../55/tree-row');
        const onTrees = st ? st.samples.filter((p) => p.hit === 2).length : 0;
        if (felled >= 4 && Math.abs(solid1 - solid0) < 40) ok(`#55 a stroke across a tree row cut ${felled}/5 trees (${onTrees} samples on trunks); the slab behind them keeps its shape (${solid0} → ${solid1} m³)`);
        else fail(`#55 tree row: ${felled}/5 felled, slab ${solid0} → ${solid1} m³`);
      }
      await debug(page, '__a.clearCamera()');
      await debug(page, '__a.training.reset()');
      await page.waitForTimeout(1500);
      await ready();
    }

    if (process.env.VOXEL_ONLY === 'stroke') {
      process.on('exit', () => console.log(failed ? 'VOXEL FAIL' : 'VOXEL PASS'));
      return;
    }

    // ---- 1. A charged Cleave across the slab: the top slides off its cut ------------------
    const crown = (await top(SLAB.x, SLAB.z)) ?? 0;
    await debug(page, '__a.teleport(0, -16)');
    // Let the zone title fade before the first shot.
    await page.waitForTimeout(5500);
    await debug(page, '__a.pause()');
    const side: [number[], number[]] = [
      [34, 18, -14],
      [0, 11, -38],
    ];
    await view(...side);
    await debug(page, '__a.step(2)');
    await shot('slab-0-before');
    const piecesBefore = (await debug<PieceInfo[]>(page, '__a.slices.pieces()')).length;
    await wield(page, 'cleave');
    await debug(page, `__a.cast('cleave', { charge: 1, path: [{ x: -20, z: -31.5 }, { x: 20, z: -31.5 }] })`);
    const frames: Buffer[] = [];
    let severed: PieceInfo | null = null;
    for (let f = 0; f < 44; f++) {
      await debug(page, '__a.step(4)');
      await ready();
      if (f % 2 === 0) frames.push(await grab());
      if (!severed) severed = (await debug<PieceInfo[]>(page, '__a.slices.pieces()')).reduce<PieceInfo | null>((best, p) => (!p.anchored && (!best || p.volume > best.volume) ? p : best), null);
      if (f === 12) await shot('slab-1-sliding');
    }
    await debug(page, '__a.step(240, { render: false })');
    await debug(page, '__a.step(2)');
    await shot('slab-2-landed');
    const after = await debug<PieceInfo[]>(page, '__a.slices.pieces()');
    const landed = after.reduce<PieceInfo | null>((best, p) => (!p.anchored && (!best || p.volume > best.volume) ? p : best), null);
    const landings = (await debug<{ landings: number }>(page, '__a.slices.stats()')).landings;
    const stump = (await top(SLAB.x, SLAB.z)) ?? 0;
    if (frames.length > 0 && SHOTS) {
      const raw = await Promise.all(frames.map((f) => sharp(f).resize(640).raw().toBuffer({ resolveWithObject: true })));
      const { width, height, channels } = raw[0].info;
      await sharp(Buffer.concat(raw.map((r) => r.data)), { raw: { width, height: height * raw.length, channels, pageHeight: height } })
        .webp({ quality: 58, delay: 133, loop: 0 })
        .toFile(`${OUT}/slab-clip.webp`);
      ok(`clip: ${frames.length} frames → ${OUT}/slab-clip.webp`);
    }
    if (severed && severed.volume > 300 && after.length > piecesBefore && stump < crown - 6 && landed && landed.y < severed.y - 2) {
      ok(`Cleave severed the slab: a ${severed.volume.toFixed(0)} m³ top left the volume as a rigid body and slid off (centre ${severed.y.toFixed(1)} → ${landed.y.toFixed(1)} m, ${Math.hypot(landed.x - severed.x, landed.z - severed.z).toFixed(1)} m along); crown ${crown.toFixed(1)} → stump ${stump.toFixed(1)} m; ${landings} landing(s) dust the ground`);
    } else {
      fail(`slab cut: severed ${JSON.stringify(severed)}, landed ${JSON.stringify(landed)}, crown ${crown.toFixed(1)}, stump ${stump.toFixed(1)}, pieces ${piecesBefore} → ${after.length}`);
    }
    // The cut face: sample the stump top across the footprint, fit a plane.
    const samples: number[][] = [];
    for (let x = -8; x <= 8; x += 2) {
      for (let z = -40; z <= -33; z += 1.5) {
        const y = await top(x, z);
        if (y !== null) samples.push([x, z, y]);
      }
    }
    const fit = planeFit(samples);
    const info = (await debug<VoxelInfo[]>(page, '__a.voxels.info()'))[0];
    if (fit.rms < 0.45 && info.fresh > 200) ok(`cut face is planar: ${samples.length} samples fit a plane tilted ${fit.tiltDeg.toFixed(0)}° with ${fit.rms.toFixed(2)} m rms; ${info.fresh} fresh-cut samples (paler rock, hot glow 1.6 s)`);
    else fail(`cut face: rms ${fit.rms.toFixed(2)} m over ${samples.length} samples, ${info.fresh} fresh samples`);
    await view([16, 22, -22], [0, 13, -37]);
    await debug(page, '__a.step(2)');
    await shot('slab-3-cut-face');
    await debug(page, '__a.resume()');
    await record();

    // ---- 2. Hollow Purple bores a tunnel; walk through it ---------------------------------
    await debug(page, '__a.training.reset()');
    await ready();
    // Past the tree row the stroke part planted: what the orb tears apart would lie in the way.
    await debug(page, '__a.teleport(0, -23.5)');
    await page.waitForTimeout(1200);
    await wield(page, 'purple');
    await debug(page, `__a.cast('purple', { target: { x: 0, z: -48 } })`);
    // The orb eats its way for over a second (#100).
    await page.waitForTimeout(3000);
    await ready();
    await record();
    const bored = !(await debug<boolean>(page, '__a.voxels.solid(0, 2.6, -36.5)')) && !(await debug<boolean>(page, '__a.voxels.solid(0, 2.6, -41)'));
    // Down in the trench, past the loose rock the orb throws onto its lip (a player jumps it; a straight walk stops there).
    await debug(page, '__a.teleport(0, -30)');
    await page.waitForTimeout(400);
    await debug(page, '__a.physics.walkTo(0, -50)');
    let pos = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 30; i++) {
      await page.waitForTimeout(250);
      pos = (await debug<{ player: { pos: { x: number; y: number; z: number } } }>(page, '__a.state()')).player.pos;
      if (pos.z < -48) break;
    }
    if (bored && pos.z < -46) ok(`Hollow Purple bored through the slab; the hero walked through the tunnel to (${pos.x.toFixed(1)}, ${pos.z.toFixed(1)}), floor y ${pos.y.toFixed(2)}`);
    else fail(`tunnel: bored ${bored}, hero stopped at (${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}, ${pos.z.toFixed(1)})`);
    await debug(page, '__a.teleport(0, -33.5)');
    await page.waitForTimeout(600);
    await view([0.4, 2.4, -31.5], [0, 2.2, -46]);
    await page.waitForTimeout(300);
    await shot('tunnel-inside');
    await view([10, 6, -18], [0, 3, -36]);
    await page.waitForTimeout(300);
    await shot('tunnel-mouth');

    // ---- 3. Repeated Starfalls dig deep -----------------------------------------------------
    await debug(page, '__a.training.reset()');
    await ready();
    await debug(page, '__a.teleport(14, -22)');
    await page.waitForTimeout(900);
    const pit = { x: 3, z: -37 };
    const start = (await top(pit.x, pit.z)) ?? 0;
    let depth = 0;
    let casts = 0;
    for (; casts < 5 && depth < 8; ) {
      await debug(page, `__a.cast('starfall', { target: { x: ${pit.x}, z: ${pit.z} }, charge: 1 })`);
      casts++;
      await page.waitForTimeout(1900);
      await ready();
      await record();
      depth = start - ((await top(pit.x, pit.z)) ?? start);
    }
    await view([22, 34, -20], [3, 12, -37]);
    await page.waitForTimeout(400);
    await shot('starfall-pit');
    if (depth >= 8) ok(`${casts} charged Starfalls dug ${depth.toFixed(1)} m into the slab (crown ${start.toFixed(1)} m), no depth clamp`);
    else fail(`Starfall pit only ${depth.toFixed(1)} m deep after ${casts} casts`);

    // ---- 4. Timing and memory ---------------------------------------------------------------
    const s = await stats();
    const maxApply = Math.max(...applyTimes);
    const maxMain = Math.max(...mainTimes);
    if (maxApply <= 150) ok(`edits swap in ≤ 150 ms: ${applyTimes.map((t) => t.toFixed(0)).join(' / ')} ms (edit → meshes + colliders live)`);
    else fail(`edit latency ${applyTimes.map((t) => t.toFixed(0)).join(' / ')} ms`);
    if (s.worker.inline === 0) ok(`Surface Nets runs on ${2} workers: ${s.worker.jobs} chunk meshes, worst ${s.worker.maxMs.toFixed(1)} ms per 32³ chunk off the main thread; main thread: edit (CSG + flood fill + chunk copies) ${mainTimes.map((t) => t.toFixed(1)).join(' / ')} ms, mesh swap ${swapTimes.map((t) => t.toFixed(1)).join(' / ')} ms; trimesh colliders ≤ ${s.maxColliderFrameMs.toFixed(1)} ms per frame`);
    else fail(`meshing ran inline ${s.worker.inline}×`);
    void maxMain;

    // ---- 5. Valley: sever a spire, save, reload ---------------------------------------------
    await debug(page, `(async () => { __a.start({ weapon: 'katana' }); await __a.voxels.ready(); })()`);
    const spires = await debug<VoxelInfo[]>(page, '__a.voxels.info()');
    const memory = spires.reduce((n, v) => n + v.bytes, 0) + slab.bytes;
    if (spires.length >= 3 && memory < 64e6) ok(`valley: ${spires.length} spires are voxel volumes (${spires.map((v) => v.id).join(', ')}); voxel memory ${(memory / 1e6).toFixed(2)} MB for both zones (budget 64 MB)`);
    else fail(`valley voxels ${spires.length}, memory ${memory}`);
    const spire = spires.find((v) => v.id === 'spire-1111') ?? spires[0];
    const sx = (spire.bounds[0] + spire.bounds[3]) / 2;
    const sz = (spire.bounds[2] + spire.bounds[5]) / 2;
    const spireTop = (await top(sx, sz)) ?? 0;
    const r = Math.hypot(sx, sz);
    const ux = sx / r;
    const uz = sz / r;
    await debug(page, `__a.teleport(${sx - ux * 26}, ${sz - uz * 26})`);
    await page.waitForTimeout(2000);
    await debug(page, '__a.pause()');
    const eye = [sx - ux * 52 - uz * 26, spireTop * 0.6 + 6, sz - uz * 52 + ux * 26];
    const look = [sx, spireTop * 0.5, sz];
    await view(eye, look);
    await debug(page, '__a.step(2)');
    await shot('spire-0-before');
    const across = 16;
    await debug(page, `__a.cast('cleave', { charge: 1, path: [{ x: ${sx - uz * across}, z: ${sz + ux * across} }, { x: ${sx + uz * across}, z: ${sz - ux * across} }] })`);
    for (let f = 0; f < 10; f++) {
      await debug(page, '__a.step(6)');
      await ready();
    }
    await shot('spire-1-sliding');
    await debug(page, '__a.step(300, { render: false })');
    await debug(page, '__a.step(2)');
    await shot('spire-2-after');
    const spireStump = (await top(sx, sz)) ?? 0;
    await debug(page, '__a.resume()');
    if (spireStump < spireTop - 8) ok(`Cleave severed ${spire.id}: top ${spireTop.toFixed(1)} → ${spireStump.toFixed(1)} m; the top rode its cut down as a rigid body`);
    else fail(`spire not severed: ${spireTop.toFixed(1)} → ${spireStump.toFixed(1)}`);
    await debug(page, `(async () => { __a.voxels.carve(${sx}, ${spireStump}, ${sz}, 4); await __a.voxels.ready(); __a.save(); })()`);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('aurelith.save.v1') ?? '{}') as { version?: number; world?: { voxel?: number[][] } });
    await openGame(page, url, 'lasting=1&seed=5&debug=1&mute=1');
    await page.waitForSelector('#btn-continue', { state: 'visible', timeout: 30_000 });
    await page.click('#btn-continue');
    await waitForPlaying(page, { timeout: 180_000 });
    await ready();
    const reloaded = (await top(sx, sz)) ?? 0;
    const ops = (await debug<number[][]>(page, '__a.voxels.ops()')).length;
    if ((saved.version ?? 0) >= 4 && (saved.world?.voxel?.length ?? 0) >= 2 && ops === saved.world!.voxel!.length && reloaded < spireStump - 2 && reloaded < spireTop - 8) {
      ok(`persistence: save v4 records ${ops} voxel ops; after reload + Continue the spire stands cut at ${reloaded.toFixed(1)} m (its top is gone, not re-simulated)`);
    } else fail(`persistence: save v${saved.version} with ${saved.world?.voxel?.length} ops, reloaded ${ops} ops, top ${reloaded.toFixed(1)} (cut ${spireStump.toFixed(1)})`);
    await debug(page, `(async () => { __a.start({ classId: 'mage' }); await __a.voxels.ready(); __a.save(); })()`);
    const anew = await page.evaluate(() => (JSON.parse(localStorage.getItem('aurelith.save.v1') ?? '{}') as { world?: { voxel?: number[][] } }).world?.voxel?.length ?? -1);
    const restored = (await top(sx, sz)) ?? 0;
    if (anew === 0 && Math.abs(restored - spireTop) < 0.5) ok(`a new journey restores the spire (${restored.toFixed(1)} m) and saves no voxel ops`);
    else fail(`new journey: ${anew} ops saved, spire top ${restored.toFixed(1)} (was ${spireTop.toFixed(1)})`);
  } catch (error) {
    fail(String(error));
  } finally {
    if (errors.length > 0) fail(`console errors: ${errors.slice(0, 3).join(' | ')}`);
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(failed ? 'VOXEL FAIL' : 'VOXEL PASS');
  process.exit(failed ? 1 : 0);
}

/** Least-squares plane y = a·x + b·z + c: rms residual and tilt. */
function planeFit(points: number[][]): { rms: number; tiltDeg: number } {
  if (points.length < 4) return { rms: Infinity, tiltDeg: 0 };
  let sxx = 0;
  let sxz = 0;
  let szz = 0;
  let sx = 0;
  let sz = 0;
  let sy = 0;
  let sxy = 0;
  let szy = 0;
  const n = points.length;
  for (const [x, z, y] of points) {
    sxx += x * x;
    sxz += x * z;
    szz += z * z;
    sx += x;
    sz += z;
    sy += y;
    sxy += x * y;
    szy += z * y;
  }
  // Solve the 3×3 normal equations by Cramer's rule.
  const m = [
    [sxx, sxz, sx],
    [sxz, szz, sz],
    [sx, sz, n],
  ];
  const v = [sxy, szy, sy];
  const det = (a: number[][]): number => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
  const d = det(m);
  const col = (i: number): number[][] => m.map((row, r) => row.map((c, k) => (k === i ? v[r] : c)));
  const a = det(col(0)) / d;
  const b = det(col(1)) / d;
  const c = det(col(2)) / d;
  let err = 0;
  for (const [x, z, y] of points) err += (y - (a * x + b * z + c)) ** 2;
  return { rms: Math.sqrt(err / n), tiltDeg: (Math.atan(Math.hypot(a, b)) * 180) / Math.PI };
}

void main();
