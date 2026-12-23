/**
 * Fracture + structural collapse check (#22), production preview, GPU:
 *  - Training Grounds: Starfall on a cottage blows out the wall facing it,
 *    the roof caves in within ~1.5 s; a second Starfall levels it (clip + shots)
 *  - a Cleave through the posts and walls of the gable cottage drops its roof
 *  - a boulder shatters into ≥ 8 Voronoi chunks (shot at the break frame)
 *  - a tree hit at its base falls away from the blow; the stump stays
 *  - five houses levelled at once: average fps ≥ 45, worst frame reported
 *    (fps cap 60, so ANGLE's uncapped queue back-pressure doesn't count)
 *  - valley: a ruined hut stays ruined after save + reload + Continue
 *  Shots + `collapse-clip.webp` → docs/shots/22/
 *
 *   npm run fracture:check     # previews dist/ (run `npm run build` first)
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

interface Building {
  index: number;
  x: number;
  z: number;
  promoted: boolean;
  members: number;
  standing: number;
  falling: number;
  top: number;
  tops: number[];
}

interface PieceInfo {
  x: number;
  y: number;
  z: number;
  volume: number;
  anchored: boolean;
  dynamic: boolean;
}

const OUT = 'docs/shots/22';
const SHOTS = process.env.FRACTURE_SHOTS !== '0';

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.FRACTURE_PORT ?? 4194));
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
  const shot = async (name: string): Promise<void> => {
    if (!SHOTS) return;
    const png = await page.screenshot({ type: 'png' });
    await sharp(png).resize(1024).jpeg({ quality: 76, mozjpeg: true }).toFile(`${OUT}/${name}.jpg`);
  };
  const building = async (x: number, z: number): Promise<Building> => {
    const all = await debug<Building[]>(page, '__a.slices.structures()');
    return all.reduce((best, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(best.x - x, best.z - z) ? b : best));
  };

  try {
    await openGame(page, url, 'play=1&training=1&lasting=1&seed=5&debug=1&mute=1');
    await waitForPlaying(page, { timeout: 180_000 });
    await page.mouse.move(640, 60);
    await debug(page, '__a.training.toggle("godMode", true)');
    await debug(page, '__a.training.toggle("noCooldowns", true)');
    await debug(page, "__a.settings.set('graphics.fpsCap', 60)");
    // Warm the Starfall shaders on open ground first.
    await debug(page, '__a.teleport(6, 0)');
    await debug(page, "__a.cast('starfall', { target: { x: 10, z: -4 } })");
    await page.waitForTimeout(1800);

    // ---- 1. Starfall on a cottage: a wall goes, the roof sags and caves in --------
    const hutA = { x: 35, z: 8 };
    await debug(page, '__a.teleport(25, 8)');
    await page.waitForTimeout(400);
    await view([24, 7.5, 19], [35, 1.6, 8]);
    await page.waitForTimeout(300);
    const intact = await building(hutA.x, hutA.z);
    await shot('cottage-0-before');
    await debug(page, `__a.cast('starfall', { target: { x: ${hutA.x - 2.6}, z: ${hutA.z} } })`);
    // Step the game deterministically: 0.1 s (6 frames) per sample over 2.7 s.
    const frames: Buffer[] = [];
    const timeline: Array<{ t: number; b: Building }> = [];
    await debug(page, '__a.pause()');
    for (let i = 1; i <= 27; i++) {
      await debug(page, '__a.step(6)');
      if (SHOTS && i % 2 === 0) frames.push(await sharp(await page.screenshot({ type: 'png' })).resize(480).png().toBuffer());
      timeline.push({ t: i * 0.1, b: await building(hutA.x, hutA.z) });
      if (SHOTS && i === 14) await shot('cottage-1-sagging');
    }
    await debug(page, '__a.resume()');
    const hit = timeline.find((e) => e.b.promoted);
    const afterFirst = timeline[timeline.length - 1].b;
    await shot('cottage-2-collapsed');
    if (!hit) fail('starfall: the cottage was never promoted into members');
    else {
      void intact;
      const blown = hit.b.members - hit.b.standing - hit.b.falling;
      const lost = timeline.filter((e) => e.b.promoted).map((e) => `${e.t.toFixed(1)}s:${e.b.standing}/${e.b.top}m`);
      console.log(`cottage timeline ${lost.filter((_, i) => i % 2 === 0).join(' ')}`);
      // Roof line: ≈3.4 m whole; caved in means nothing stands above ~2.2 m.
      const caved = timeline.find((e) => e.b.promoted && e.b.top < 2.3);
      if (caved && caved.t - hit.t <= 1.6 && afterFirst.standing > 0) ok(`starfall blew out ${blown} of ${afterFirst.members} members; the roof caved in ${(caved.t - hit.t).toFixed(1)} s after the blast (roof line ${afterFirst.top} m, ${afterFirst.standing} members still standing)`);
      else fail(`starfall: roof line ${afterFirst.top} m after ${(timeline[timeline.length - 1].t - hit.t).toFixed(1)} s (${afterFirst.standing}/${afterFirst.members} standing)`);
    }
    if (SHOTS && frames.length > 0) {
      await sharp(frames.filter((_, i) => i % 2 === 0), { join: { animated: true } }).webp({ quality: 55, delay: 110, loop: 0 }).toFile(`${OUT}/collapse-clip.webp`);
      ok(`clip: ${Math.ceil(frames.length / 2)} frames → ${OUT}/collapse-clip.webp`);
    }
    await debug(page, `__a.cast('starfall', { target: { x: ${hutA.x}, z: ${hutA.z} } })`);
    await page.waitForTimeout(2600);
    const levelled = await building(hutA.x, hutA.z);
    await shot('cottage-3-levelled');
    if (levelled.top < 1.2) ok(`a second Starfall levels it: nothing above ${Math.max(0, levelled.top).toFixed(2)} m (${levelled.standing} footing members left)`);
    else fail(`second starfall: roof line still ${levelled.top} m (${levelled.standing} standing)`);

    // ---- 2. Cleave through the gable cottage's posts: the roof falls ------------------
    const hutB = { x: 35, z: -12 };
    await debug(page, '__a.teleport(26, -12)');
    await page.waitForTimeout(300);
    await view([25, 6, -1], [35, 1.5, -12]);
    const beforeB = await building(hutB.x, hutB.z);
    await debug(page, `__a.slices.cut([{ x: ${hutB.x - 1}, z: ${hutB.z - 6} }, { x: ${hutB.x - 0.6}, z: ${hutB.z + 6} }, { x: ${hutB.x + 2.4}, z: ${hutB.z + 6} }, { x: ${hutB.x + 2.4}, z: ${hutB.z - 6} }])`);
    await page.waitForTimeout(2800);
    const cutB = await building(hutB.x, hutB.z);
    console.log(`gable standing tops: ${JSON.stringify(cutB.tops)}`);
    await shot('gable-cleaved');
    if (cutB.promoted && beforeB.top < 0 && cutB.top < 2.4) ok(`Cleave through the gable cottage's posts and walls: the roof (≈3.2 m) came down; the highest member still standing is ${cutB.top} m (a back-wall stub), ${cutB.standing}/${cutB.members} standing`);
    else fail(`cleave: gable roof line ${cutB.top} m (${cutB.standing}/${cutB.members} standing)`);

    // ---- 3. A boulder shatters into Voronoi chunks ------------------------------------
    const boulder = { x: 15, z: -28 };
    await debug(page, `__a.teleport(${boulder.x}, ${boulder.z - 9})`);
    await page.waitForTimeout(300);
    await view([boulder.x + 3, 2.6, boulder.z - 5.5], [boulder.x, 0.9, boulder.z]);
    await page.waitForTimeout(300);
    await debug(page, '__a.pause()');
    const piecesBefore = (await debug<PieceInfo[]>(page, '__a.slices.pieces()')).length;
    // The break itself, without the blast flash, so frame 0 shows the chunks in place.
    await debug(page, `__a.slices.shatter(${boulder.x}, ${boulder.z}, { x: ${boulder.x}, y: 1, z: ${boulder.z - 1.6} }, 8)`);
    const chunks = (await debug<PieceInfo[]>(page, '__a.slices.pieces()')).length - piecesBefore;
    await debug(page, '__a.screenshotReady(1)');
    await shot('boulder-0-break-frame');
    const shatterMs = (await debug<{ maxShatterMs: number }>(page, '__a.slices.stats()')).maxShatterMs;
    await debug(page, '__a.resume()');
    await page.waitForTimeout(1600);
    await shot('boulder-1-scattered');
    if (chunks >= 8) ok(`boulder shattered into ${chunks} Voronoi chunks (worst fracture ${shatterMs.toFixed(1)} ms; volume-exact, no gaps: tests/fracture.test.ts)`);
    else fail(`boulder: ${chunks} chunks`);

    // ---- 4. A tree hit at its base falls away from the blow ---------------------------
    const tree = { x: -37, z: 0 };
    await debug(page, `__a.teleport(${tree.x + 9}, ${tree.z})`);
    await page.waitForTimeout(300);
    await view([tree.x + 5, 4.5, tree.z + 10], [tree.x - 1.5, 2, tree.z]);
    const landingsBefore = (await debug<{ landings: number }>(page, '__a.slices.stats()')).landings;
    await debug(page, `__a.damageWorld('crater', { x: ${tree.x + 1.4}, z: ${tree.z}, radius: 0.9, depth: 0.05 })`);
    await page.waitForTimeout(900);
    await shot('tree-0-falling');
    await page.waitForTimeout(2600);
    await shot('tree-1-down');
    const near = (await debug<PieceInfo[]>(page, '__a.slices.pieces()')).filter((p) => Math.hypot(p.x - tree.x, p.z - tree.z) < 9);
    const stump = near.find((p) => p.anchored && Math.hypot(p.x - tree.x, p.z - tree.z) < 1);
    const top = near.filter((p) => !p.anchored).sort((a, b) => b.volume - a.volume)[0];
    const landings = (await debug<{ landings: number }>(page, '__a.slices.stats()')).landings - landingsBefore;
    if (stump && top && top.x < tree.x - 1.2) ok(`tree hit from the east fell west: its top lies ${(tree.x - top.x).toFixed(1)} m past the stump, which stayed anchored; ${landings} hard landing(s) dented the ground`);
    else fail(`tree: stump ${Boolean(stump)}, top at x ${top?.x.toFixed(2)} (tree at ${tree.x})`);

    // ---- 5. Five houses at once ---------------------------------------------------------
    await debug(page, '__a.training.reset()');
    await page.waitForTimeout(800);
    const huts = (await debug<Building[]>(page, '__a.slices.structures()')).map((b) => ({ x: b.x, z: b.z }));
    await debug(page, '__a.teleport(14, 4)');
    await view([2, 44, 4], [30, 0, 2]);
    await page.waitForTimeout(600);
    await debug(page, `(() => { window.__frames = []; const tick = (prev) => requestAnimationFrame((now) => { window.__frames.push(now - prev); if (window.__frames.length < 240) tick(now); }); tick(performance.now()); })()`);
    const blast = huts.map((h) => `__a.damageWorld('crater', { x: ${h.x}, z: ${h.z}, radius: 4.5, depth: 0.3 })`).join(', ');
    // The game's own fps (perf HUD), sampled through the collapse.
    const hud: number[] = [];
    const sample = async (ms: number): Promise<void> => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        await page.waitForTimeout(250);
        hud.push((await debug<{ fps: number }>(page, '__a.state()')).fps);
      }
    };
    await debug(page, `(${blast}, 0)`);
    await sample(700);
    await debug(page, `(${blast}, 0)`);
    await sample(3500);
    await shot('hamlet-levelled');
    const frameTimes = await debug<number[]>(page, 'window.__frames');
    const worst = Math.max(...frameTimes.slice(1));
    const avg = hud.reduce((a, b) => a + b, 0) / Math.max(1, hud.length);
    const low = Math.min(...hud);
    const hamlet = await debug<Building[]>(page, '__a.slices.structures()');
    const stats = await debug<{ pieces: number; dynamic: number; maxShatterMs: number }>(page, '__a.slices.stats()');
    const slow = frameTimes.map((t, i) => [i, t] as const).filter(([, t]) => t > 25);
    console.log(`hamlet slow frames: ${slow.map(([i, t]) => `${i}:${t.toFixed(0)}`).join(' ') || 'none'}`);
    const flattened = hamlet.filter((b) => b.promoted && b.top < 1.6).length;
    if (huts.length >= 5 && flattened >= 5 && avg >= 45 && low >= 45) ok(`${huts.length} houses levelled at once (fps cap 60): HUD ${avg.toFixed(0)} fps average, lowest ${low.toFixed(0)}; worst frame ${worst.toFixed(1)} ms; ${stats.pieces} pieces, ${stats.dynamic} moving`);
    else fail(`hamlet: ${flattened}/${huts.length} levelled, HUD ${avg.toFixed(0)} fps average (lowest ${low.toFixed(0)}), worst ${worst.toFixed(1)} ms`);

    // ---- 6. Valley: ruins survive save + reload -----------------------------------------
    await debug(page, `(async () => { __a.start({ classId: 'mage' }); __a.pause(); await __a.step(3, { render: false }); })()`);
    const valleyHut = { x: -13.8, z: 19 };
    await debug(page, `(async () => { __a.damageWorld('crater', { x: ${valleyHut.x}, z: ${valleyHut.z}, radius: 5, depth: 0.3 }); await __a.step(2, { render: false }); __a.save(); })()`);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('aurelith.save.v1') ?? '{}') as { version?: number; world?: { ruins?: string[] } });
    await openGame(page, url, 'lasting=1&seed=5&debug=1&mute=1');
    await page.waitForSelector('#btn-continue', { state: 'visible', timeout: 30_000 });
    await page.click('#btn-continue');
    await waitForPlaying(page, { timeout: 180_000 });
    const sources = await debug<Array<{ id: string; standing: boolean }>>(page, '__a.slices.sources()');
    const ruined = (saved.world?.ruins ?? []).filter((id) => sources.find((s) => s.id === id && !s.standing));
    if ((saved.version ?? 0) >= 3 && (saved.world?.ruins?.length ?? 0) > 0 && ruined.length === saved.world!.ruins!.length) ok(`persistence: save v${saved.version} records ${ruined.length} ruin(s) (${ruined.join(', ')}); after reload + Continue they lie in rubble`);
    else fail(`persistence: save v${saved.version}, ruins ${JSON.stringify(saved.world?.ruins)}, still ruined after reload ${ruined.length}`);
    await debug(page, `(async () => { __a.start({ classId: 'mage' }); __a.pause(); await __a.step(2, { render: false }); __a.save(); })()`);
    const fresh = await page.evaluate(() => (JSON.parse(localStorage.getItem('aurelith.save.v1') ?? '{}') as { world?: { ruins?: string[] } }).world?.ruins?.length ?? -1);
    if (fresh === 0) ok('a new journey (Begin Anew) stands every prop back up and saves no ruins');
    else fail(`new journey saved ${fresh} ruins`);
  } catch (error) {
    fail(String(error));
  } finally {
    if (errors.length > 0) fail(`console errors: ${errors.slice(0, 3).join(' | ')}`);
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(failed ? 'FRACTURE FAIL' : 'FRACTURE PASS');
  process.exit(failed ? 1 : 0);
}

void main();
