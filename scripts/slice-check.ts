/**
 * Plane slicing check (#21), production preview, GPU:
 *  - Training Grounds, cold (fresh page load, stepped frames): the first
 *    charged Cleave on the voxel slab links no program (worst frame printed)
 *    (#45; `SLICE_ONLY=cold` runs only this)
 *  - Training Grounds: one real Cleave (debug cast, its drawn path) through a
 *    tree line, the mountain-slab test block, the pillar row and a hut; every
 *    one of them is promoted into an anchored stump plus a falling top
 *  - re-slicing a fallen piece composes (generation ≥ 4)
 *  - Reset world stands everything back up
 *  - valley: one Cleave through 15 grove trees: no single slice over 12 ms
 *    (cuts run in a 6 ms/frame queue) and no frame over 100 ms (fps cap 60, so
 *    ANGLE's uncapped queue back-pressure doesn't count). The impact frame
 *    itself (trench carve, debris, first physics step, terrain texture upload)
 *    is 50–80 ms on the RTX 4060 with or without slicing: see #40.
 *  - valley: a Cleave severs a crag spire outside the walk bounds
 *  - before/after shots + an animated WebP clip → docs/shots/21/
 *
 *   npm run slice:check       # previews dist/ (run `npm run build` first)
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { wield } from './lib/wield';

interface SourceInfo {
  id: string;
  standing: boolean;
  x: number;
  z: number;
  radius: number;
  height: number;
}

interface PieceInfo {
  x: number;
  y: number;
  z: number;
  volume: number;
  anchored: boolean;
  dynamic: boolean;
  generation: number;
}

const OUT = 'docs/shots/21';
const SHOTS = process.env.SLICE_SHOTS !== '0';
/** `SLICE_ONLY=cold`: only the cold first cut on the Training slab (#45). */
const COLD_ONLY = process.env.SLICE_ONLY === 'cold';

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.SLICE_PORT ?? 4192));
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
  const shot = async (name: string, eye: number[], at: number[]): Promise<void> => {
    if (!SHOTS) return;
    await debug(page, `(async () => { __a.camera({ x: ${eye[0]}, y: ${eye[1]}, z: ${eye[2]} }, { x: ${at[0]}, y: ${at[1]}, z: ${at[2]} }); await __a.screenshotReady(2); })()`);
    const png = await page.screenshot({ type: 'png' });
    await sharp(png).resize(1024).jpeg({ quality: 78, mozjpeg: true }).toFile(`${OUT}/${name}.jpg`);
  };

  try {
    /* ---- Training Grounds, cold: the first cut on the voxel slab (#45) ---------- */
    // A fresh page load and the charged Cleave voxel:check uses, stepped one
    // frame at a time (wall time per rendered step; SwiftShader-safe). Its impact
    // frame used to link the ring material's two passes, which warm-up had
    // compiled for the valley's lights: ~180 ms on WSLg.
    await openGame(page, url, 'play=1&training=1&lasting=1&seed=5&debug=1&mute=1');
    await waitForPlaying(page, { timeout: 180_000 });
    await page.mouse.move(640, 60);
    await debug(page, '__a.voxels.ready()');
    await debug(page, '__a.teleport(0, -16)');
    await page.waitForTimeout(5500);
    await debug(page, '__a.pause()');
    await debug(page, '__a.camera({ x: 34, y: 18, z: -14 }, { x: 0, y: 11, z: -38 })');
    await debug(page, '__a.step(2)');
    await wield(page, 'cleave');
    const cold = await debug<{ frames: number[]; before: number; peak: number; edits: number }>(
      page,
      `(async () => {
        const before = __a.perf().programs;
        let peak = before;
        const frames = [];
        __a.cast('cleave', { charge: 1, path: [{ x: -20, z: -31.5 }, { x: 20, z: -31.5 }] });
        for (let i = 0; i < 90; i++) {
          const t = performance.now();
          await __a.step(1);
          frames.push(performance.now() - t);
          peak = Math.max(peak, __a.perf().programs);
        }
        return { frames, before, peak, edits: __a.voxels.stats().edits };
      })()`,
    );
    const coldWorst = Math.max(...cold.frames);
    const coldAt = cold.frames.indexOf(coldWorst);
    const linked = cold.peak - cold.before;
    console.log(`first slab cut frames > 25 ms: ${cold.frames.map((t, i) => [i, t] as const).filter(([, t]) => t > 25).map(([i, t]) => `${i}:${t.toFixed(0)}`).join(' ')}`);
    const coldLine = `worst frame ${coldWorst.toFixed(1)} ms (step ${coldAt} of ${cold.frames.length}), ${linked} program(s) linked`;
    if (cold.edits < 1) fail('first slab cut: the Cleave made no voxel edit');
    // The frame still carries the slab's CPU work (first physics step with the
    // severed top, slicing, trench, terrain texture sync upload: #40), ~110–200 ms
    // on WSLg; the bound only catches a return of program links / first-use stalls.
    else if (linked > 0 || coldWorst > 400) fail(`first slab cut (cold): ${coldLine} (want 0 programs, ≤ 400 ms)`);
    else ok(`first slab cut (cold): ${coldLine}`);
    await debug(page, '__a.resume()');
    await debug(page, '__a.clearCamera()');
    if (COLD_ONLY) return;

    /* ---- Training Grounds: the acceptance cut ---------------------------------- */
    await openGame(page, url, 'play=1&training=1&lasting=1&seed=5&debug=1&mute=1');
    await waitForPlaying(page, { timeout: 180_000 });
    await page.waitForTimeout(5000); // let the zone title fade
    const path = [
      { x: -36.6, z: -17 },
      { x: -36.6, z: -13 },
      { x: -37, z: 0 },
      { x: -36, z: 12 },
      { x: -31, z: 24 },
      { x: -28.6, z: 35.1 },
      { x: -13, z: 35 },
      { x: -1, z: 41 },
      { x: 3, z: 43 },
    ];
    let length = 0;
    for (let i = 1; i < path.length; i++) length += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
    const targets = ['tree-7127', 'tree-7113', 'tree-7101', 'slab-7601', 'pillar-7401', 'pillar-7403', 'pillar-7409', 'pillar-7411', 'hut-7231'];
    await debug(page, '__a.teleport(-44, 18)');
    await page.waitForTimeout(1500);
    await debug(page, '__a.pause()');
    const overview: [number[], number[]] = [
      [-62, 22, 14],
      [-24, 2, 22],
    ];
    await shot('training-before', ...overview);
    await wield(page, 'cleave');
    await debug(page, `__a.cast('cleave', { path: ${JSON.stringify(path)} })`);
    // Clip: the cast resolves after its windup, then the halves slide off.
    const frames: Buffer[] = [];
    for (let f = 0; f < 36; f++) {
      await debug(page, '__a.step(3)');
      if (SHOTS && f % 2 === 0) {
        const [eye, look] = overview;
        await debug(page, `(async () => { __a.camera({ x: ${eye[0]}, y: ${eye[1]}, z: ${eye[2]} }, { x: ${look[0]}, y: ${look[1]}, z: ${look[2]} }); await __a.screenshotReady(1); })()`);
        frames.push(await sharp(await page.screenshot({ type: 'png' })).resize(480).png().toBuffer());
      }
    }
    const sources = await debug<SourceInfo[]>(page, '__a.slices.sources()');
    const cut = targets.filter((id) => sources.some((s) => s.id.endsWith(id) && !s.standing));
    const missed = targets.filter((id) => !cut.includes(id));
    if (missed.length > 0) fail(`acceptance cut (${length.toFixed(0)} m) missed ${missed.join(', ')}`);
    else ok(`one ${length.toFixed(0)} m Cleave sliced all ${targets.length}: 3 trees, the mountain slab, 4 pillars and a hut`);
    await debug(page, '__a.step(240, { render: false })');
    const pieces = await debug<PieceInfo[]>(page, '__a.slices.pieces()');
    const anchored = pieces.filter((p) => p.anchored).length;
    const loose = pieces.filter((p) => !p.anchored);
    const fell = loose.filter((p) => p.y < 6).length;
    // #22: a building comes apart member by member (its own stumps stay members, not anchored).
    const buildings = (await debug<Array<{ promoted: boolean }>>(page, '__a.slices.structures()')).filter((b) => b.promoted).length;
    if (anchored + buildings < targets.length || loose.length < targets.length) fail(`pieces: ${anchored} anchored + ${buildings} building(s), ${loose.length} loose (want ≥ ${targets.length} each)`);
    else ok(`${pieces.length} pieces: ${anchored} anchored stumps + ${buildings} building cut member by member, ${loose.length} tops slid off (${fell} on the ground after 4 s)`);
    await shot('training-after', ...overview);
    await shot('training-slab', [-24, 7, 16], [-31, 3, 24]);
    await shot('training-pillars', [-20, 4.5, 26], [-20, 1, 35]);
    if (SHOTS && frames.length > 0) {
      await sharp(frames, { join: { animated: true } }).webp({ quality: 60, delay: 100, loop: 0 }).toFile(`${OUT}/cleave-clip.webp`);
      ok(`clip: ${frames.length} frames → ${OUT}/cleave-clip.webp`);
    }

    // Re-slicing: follow one lineage for three more generations.
    let generation = 1;
    for (let g = 0; g < 3; g++) {
      const all = await debug<PieceInfo[]>(page, '__a.slices.pieces()');
      const next = all.filter((p) => !p.anchored && p.volume > 0.05 && p.generation === generation).sort((a, b) => b.volume - a.volume)[0];
      if (!next) break;
      const sliced = await debug<boolean>(page, `__a.slices.plane(${next.x}, ${next.z}, { x: ${Math.cos(g * 2.1)}, y: 0.3, z: ${Math.sin(g * 2.1)} }, ${next.y})`);
      await debug(page, '__a.step(30, { render: false })');
      if (!sliced) break;
      generation++;
    }
    if (generation < 4) fail(`re-slicing stopped at generation ${generation}`);
    else ok(`re-sliced a fallen piece through generation ${generation}`);

    await debug(page, '__a.training.reset()');
    await debug(page, '__a.step(2, { render: false })');
    const after = await debug<SourceInfo[]>(page, '__a.slices.sources()');
    const stats = await debug<{ pieces: number }>(page, '__a.slices.stats()');
    if (after.some((s) => !s.standing) || stats.pieces !== 0) fail(`reset: ${after.filter((s) => !s.standing).length} still cut, ${stats.pieces} pieces`);
    else ok('Reset world stands every prop back up and clears the pieces');
    await debug(page, '__a.resume()');

    /* ---- Valley: a grove and a spire ------------------------------------------ */
    await openGame(page, url, 'play=1&lasting=1&seed=5&debug=1&mute=1');
    await waitForPlaying(page, { timeout: 180_000 });
    await page.waitForTimeout(4000);
    await debug(page, "__a.settings.set('graphics.fpsCap', 60)");
    const valley = await debug<SourceInfo[]>(page, '__a.slices.sources()');
    const grove = valley.filter((s) => s.id.startsWith('grove-tree'));
    // A greedy stroke through 15 trees, starting from the westmost.
    const route: SourceInfo[] = [];
    let at = [...grove].sort((a, b) => a.x - b.x)[0];
    const left = new Set(grove);
    while (at && route.length < 15) {
      route.push(at);
      left.delete(at);
      let best: SourceInfo | null = null;
      for (const s of left) if (!best || Math.hypot(s.x - at.x, s.z - at.z) < Math.hypot(best.x - at.x, best.z - at.z)) best = s;
      at = best!;
    }
    const forest = route.map((s) => ({ x: s.x, z: s.z }));
    await debug(page, `__a.teleport(${forest[0].x - 4}, ${forest[0].z - 4})`);
    await page.waitForTimeout(2500);
    await debug(page, `(() => { window.__frames = []; const tick = (prev) => requestAnimationFrame((now) => { window.__frames.push(now - prev); if (window.__frames.length < 360) tick(now); }); tick(performance.now()); })()`);
    await wield(page, 'cleave');
    await debug(page, `__a.cast('cleave', { path: ${JSON.stringify(forest)} })`);
    await page.waitForTimeout(4500);
    const frameTimes = await debug<number[]>(page, 'window.__frames');
    const worst = Math.max(...frameTimes);
    const slow = frameTimes.map((t, i) => [i, t] as const).filter(([, t]) => t > 25);
    console.log(`forest slow frames: ${slow.map(([i, t]) => `${i}:${t.toFixed(0)}`).join(' ')}`);
    const forestStats = await debug<{ slices: number; maxSliceMs: number }>(page, '__a.slices.stats()');
    const felled = (await debug<SourceInfo[]>(page, '__a.slices.sources()')).filter((s) => s.id.startsWith('grove-tree') && !s.standing).length;
    if (felled < 15) fail(`forest: only ${felled}/15 trees cut`);
    if (worst > 100) fail(`forest: worst frame ${worst.toFixed(1)} ms (> 100)`);
    if (forestStats.maxSliceMs > 12) fail(`forest: a single slice took ${forestStats.maxSliceMs.toFixed(1)} ms (> 12)`);
    if (felled >= 15 && worst <= 100 && forestStats.maxSliceMs <= 12) ok(`forest of 15 trees in one Cleave: slowest slice ${forestStats.maxSliceMs.toFixed(1)} ms; worst frame ${worst.toFixed(1)} ms over ${frameTimes.length} frames (the impact frame, see #40)`);

    // A spire beyond the walk bounds: the nearest crag over 25 m tall.
    const spires = valley.filter((s) => s.id.startsWith('crag') && s.height > 25 && (Math.abs(s.x) > 100 || Math.abs(s.z) > 100));
    spires.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
    const spire = spires[0];
    if (!spire) fail('no crag spire found outside the walk bounds');
    else {
      const r = Math.hypot(spire.x, spire.z);
      const ux = spire.x / r;
      const uz = spire.z / r;
      // Stand ~40 m inside it and slash across its base, tangentially.
      const sx = spire.x - ux * 40;
      const sz = spire.z - uz * 40;
      await debug(page, `__a.teleport(${sx}, ${sz})`);
      await page.waitForTimeout(2500);
      await debug(page, '__a.pause()');
      const eye = [spire.x - ux * 55 - uz * 22, spire.height * 0.45 + 8, spire.z - uz * 55 + ux * 22];
      const look = [spire.x, spire.height * 0.35, spire.z];
      await shot('spire-before', eye, look);
      const across = spire.radius + 4;
      await wield(page, 'cleave');
      await debug(page, `__a.cast('cleave', { path: [{ x: ${spire.x - uz * across}, z: ${spire.z + ux * across} }, { x: ${spire.x + uz * across}, z: ${spire.z - ux * across} }] })`);
      await debug(page, '__a.step(40)');
      await debug(page, '__a.step(80)');
      await shot('spire-falling', eye, look);
      await debug(page, '__a.step(200, { render: false })');
      await shot('spire-after', eye, look);
      const standing = (await debug<SourceInfo[]>(page, '__a.slices.sources()')).find((s) => s.id === spire.id)?.standing;
      const playerX = (await debug<{ player: { pos: { x: number; z: number } } }>(page, '__a.state()')).player.pos;
      if (standing) fail(`spire ${spire.id} at (${spire.x.toFixed(0)}, ${spire.z.toFixed(0)}) still standing`);
      else ok(`severed ${spire.id}, ${spire.height.toFixed(0)} m tall at (${spire.x.toFixed(0)}, ${spire.z.toFixed(0)}), from (${playerX.x.toFixed(0)}, ${playerX.z.toFixed(0)}) inside the walk bounds`);
      await debug(page, '__a.resume()');
    }

    const drawn = await debug<{ drawCalls: number }>(page, '__a.state()');
    ok(`valley draw calls after the cuts: ${drawn.drawCalls}`);
  } finally {
    if (errors.length > 0) fail(`console errors: ${errors.slice(0, 3).join(' | ')}`);
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(failed ? 'SLICE FAIL' : 'SLICE PASS');
  if (failed) process.exitCode = 1;
}

void (async (): Promise<void> => {
  try {
    await main();
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
})();

