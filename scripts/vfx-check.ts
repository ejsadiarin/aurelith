/**
 * VFX check (#16), production preview, GPU, Training Grounds:
 *  - contact sheet: every signature art at four beats (anticipation,
 *    release, impact, dissipation) → docs/shots/16/contact-sheet.jpg
 *  - allocation stability: 100 casts across the arts leave the renderer's
 *    geometry / texture / program counts and the scene's material count flat
 *  - stress: Medium preset, Starfall + Purple + Rasengan + Thunder + 3 Tidal
 *    forms every 2 s around 12 husks, three waves → ≥ 60 fps
 *  Shots → docs/shots/16/
 *
 *   npm run vfx:check      # previews dist/ (run `npm run build` first)
 *   VFX_ONLY=sheet,alloc,stress  VFX_SHOTS=0
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { wield } from './lib/wield';

interface Stats { kit: { active: number; spawned: number; stolen: number; perKind: Record<string, number> }; matter: { active: number; spawned: number }; geometries: number; textures: number; programs: number; materials: number; objects: number }

const OUT = 'docs/shots/16';
const SHOTS = process.env.VFX_SHOTS !== '0';
const ONLY = process.env.VFX_ONLY?.split(',');
const want = (k: string): boolean => !ONLY || ONLY.includes(k);
let failed = false;
const ok = (m: string): void => console.log(`ok   ${m}`);
const fail = (m: string): void => {
  failed = true;
  console.log(`FAIL ${m}`);
};

/** label, cast expression (hero at 0,30 facing −z toward the 0,18 target). */
const ARTS: [string, string, number?][] = [
  ['Zoltraak', `__a.cast('zoltraak', { target: { x: 1, z: 16 }, charge: 0.2 })`],
  ['Zoltraak (sniper)', `__a.cast('zoltraak', { target: { x: 1, z: 14 }, charge: 1 })`],
  ['Hollow Purple', `__a.cast('purple', { target: { x: 0, z: 18 } })`, 24],
  ['Rasengan', `__a.cast('rasengan', { target: { x: 0, z: 22 }, charge: 1 })`],
  ['Cleave', `__a.cast('cleave', { target: { x: 0, z: 18 } })`],
  ['Thunder', `__a.cast('thunder', { target: { x: 0, z: 20 }, charge: 0.3 })`],
  ['Honoikazuchi', `__a.cast('thunder', { target: { x: 0, z: 20 }, charge: 1 })`],
  ['Starfall', `__a.cast('starfall', { target: { x: 0, z: 19 }, charge: 0.9 })`, 50],
  ['Nova', `__a.cast('nova', { target: { x: 0, z: 26 } })`],
  ['Lance', `__a.cast('beam', { target: { x: 0, z: 16 } })`],
  ['Mend', `__a.cast('mend', { target: { x: 0, z: 30 } })`],
  ['Tidal III', `__a.castTidal(3)`],
  ['Tidal dragon', `__a.castTidal(6)`],
];
/** #85: the art a cast expression needs in hand. */
const artOf = (cast: string): string => (cast.includes('castTidal') ? 'breath' : /cast\('(\w+)'/.exec(cast)![1]);
const BEATS = ['anticipation', 'release', 'impact', 'dissipation'];

const preview = await startPreview(4196);
const browser = await launchChromium(false);
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = captureErrors(page);
try {
  await openGame(page, preview.url, 'play=1&training=1&seed=16&debug=1&mute=1');
  await waitForPlaying(page);
  await debug(page, `(async () => {
    __a.training.toggle('noCooldowns', true); __a.training.toggle('infiniteFocus', true); __a.training.toggle('godMode', true);
    __a.settings.set('graphics.fpsCap', 0);
    __a.teleport(0, 30); __a.pause(); await __a.step(30);
  })()`);
  const hud = (shown: boolean): Promise<unknown> =>
    debug(page, `(() => { for (const e of document.body.children) if (e instanceof HTMLElement && e.tagName !== 'CANVAS' && !e.querySelector('canvas')) e.style.visibility = ${shown ? "''" : "'hidden'"}; for (const e of document.querySelectorAll('#game-root > :not(canvas)')) if (e instanceof HTMLElement) e.style.visibility = ${shown ? "''" : "'hidden'"}; })()`);
  const stats = (): Promise<Stats> => debug<Stats>(page, '__a.vfx.stats()');
  const pose = `__a.camera({ x: 15, y: 8, z: 31 }, { x: 0, y: 1.6, z: 21 })`;
  mkdirSync(OUT, { recursive: true });

  if (want('sheet')) {
    await hud(false);
    const rows: Buffer[][] = [];
    const tile = async (): Promise<Buffer> =>
      sharp(await page.screenshot({ type: 'png' })).resize(320, 180).png().toBuffer();
    for (const [label, cast, impactAfter] of ARTS) {
      await debug(page, `(async () => { await __a.step(90, { render: false }); __a.vfx.clear(); __a.training.reset(); __a.teleport(0, 30); ${pose}; await __a.step(20); })()`);
      // An art draws with the kit (light) or with matter (#78); either counts.
      const drawn = (s: Stats): number => s.kit.spawned + s.matter.spawned;
      const start = await stats();
      const before = drawn(start);
      await wield(page, artOf(cast));
      await debug(page, cast);
      const row: Buffer[] = [];
      // Anticipation: a few frames into the windup (or the first kit frame).
      await debug(page, '__a.step(3)');
      row.push(await tile());
      // Release: the first frame anything spawns for this art (≤ 2 s).
      let spawnedAt = -1;
      for (let i = 0; i < 120; i++) {
        if (drawn(await stats()) > before) {
          spawnedAt = i;
          break;
        }
        await debug(page, '__a.step(1)');
      }
      if (spawnedAt < 0) fail(`${label}: no kit or matter layer spawned within 2 s`);
      await debug(page, '__a.step(3)');
      row.push(await tile());
      await debug(page, `__a.step(${impactAfter ?? 10})`);
      row.push(await tile());
      await debug(page, '__a.step(26)');
      row.push(await tile());
      rows.push(row);
      const s = await stats();
      console.log(`     ${label.padEnd(18)} kit layers ${s.kit.spawned - start.kit.spawned}, matter ${s.matter.spawned - start.matter.spawned}`);
    }
    if (SHOTS) {
      const labels = Buffer.from(
        `<svg width="1280" height="${rows.length * 180}">${ARTS.map(
          ([l], r) => `<text x="8" y="${r * 180 + 22}" font-family="sans-serif" font-size="17" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">${l}</text>`,
        ).join('')}${BEATS.map((b, c) => `<text x="${c * 320 + 316}" y="${rows.length * 180 - 8}" text-anchor="end" font-family="sans-serif" font-size="14" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">${b}</text>`).join('')}</svg>`,
      );
      const sheet = await sharp({ create: { width: 1280, height: 180 * rows.length, channels: 3, background: '#1b1a22' } })
        .composite([...rows.flatMap((row, r) => row.map((input, c) => ({ input, left: c * 320, top: r * 180 }))), { input: labels, left: 0, top: 0 }])
        .png()
        .toBuffer();
      await sharp(sheet)
        .resize(1024)
        .jpeg({ quality: 70, mozjpeg: true })
        .toFile(`${OUT}/contact-sheet.jpg`);
    }
    await hud(true);
    ok(`contact sheet: ${ARTS.length} arts × 4 beats → ${OUT}/contact-sheet.jpg`);
  }

  if (want('alloc')) {
    // Warm every art (lazy materials), settle, then 100 casts round-robin.
    await debug(page, '__a.clearCamera()');
    // Lazily grown pools (meteors, beams, flashes) reach their caps at the
    // same cadence first; after that nothing may grow.
    for (const [, cast] of ARTS) {
      await wield(page, artOf(cast));
      await debug(page, `(async () => { for (let i = 0; i < 25; i++) { __a.teleport(0, 30); ${cast}; await __a.step(i % 10 === 9 ? 2 : 6, { render: i % 10 === 9 }); } await __a.step(60); })()`);
    }
    await wield(page, 'starfall');
    await debug(page, `(async () => { await __a.step(300); __a.training.reset(); __a.teleport(0, 30); await __a.step(30); })()`);
    const a = await stats();
    const censusA = await debug<Record<string, number>>(page, '__a.vfx.census()');
    // 100 casts of each art; every 10th cast renders, the rest simulate.
    for (const [label, cast] of ARTS) {
      await wield(page, artOf(cast));
      await debug(page, `(async () => {
        for (let i = 0; i < 100; i++) {
          __a.teleport(0, 30); ${cast};
          await __a.step(i % 10 === 9 ? 2 : 6, { render: i % 10 === 9 });
          if (i % 25 === 24) { await __a.step(40, { render: false }); __a.training.reset(); }
        }
      })()`);
      console.log(`     100× ${label}`);
    }
    await wield(page, 'starfall');
    await debug(page, `(async () => { await __a.step(300); __a.training.reset(); __a.teleport(0, 30); await __a.step(30); })()`);
    const b = await stats();
    const line = `geometries ${a.geometries}→${b.geometries}, textures ${a.textures}→${b.textures}, programs ${a.programs}→${b.programs}, scene materials ${a.materials}→${b.materials}, objects ${a.objects}→${b.objects}; kit layers ${b.kit.spawned - a.kit.spawned} (stolen ${b.kit.stolen - a.kit.stolen})`;
    if (b.geometries - a.geometries <= 2 && b.textures === a.textures && b.programs === a.programs && b.materials <= a.materials && b.objects <= a.objects) ok(`100 casts of each of ${ARTS.length} arts allocate nothing that stays: ${line}`);
    else {
      fail(`allocation drift after 100 casts of each art: ${line}`);
      const censusB = await debug<Record<string, number>>(page, '__a.vfx.census()');
      for (const key of new Set([...Object.keys(censusA), ...Object.keys(censusB)])) {
        if ((censusA[key] ?? 0) !== (censusB[key] ?? 0)) console.log(`       ${key}: ${censusA[key] ?? 0} → ${censusB[key] ?? 0}`);
      }
    }
  }

  if (want('stress')) {
    await debug(page, `(async () => { __a.settings.preset('medium'); __a.settings.set('graphics.fpsCap', 0); __a.clearCamera(); __a.training.reset(); __a.teleport(0, 30); __a.resume(); })()`);
    await page.waitForTimeout(1500);
    // The ticket's "everything at once": Starfall + Purple + Rasengan + Thunder +
    // 3 Tidal forms inside 2 s, around 12 husks; three waves, real time.
    await debug(page, `(() => { for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; __a.spawnEnemy('husk', Math.sin(a) * 7, 21 + Math.cos(a) * 7); } })()`);
    await page.waitForTimeout(800);
    const WAVE = [
      `__a.cast('starfall', { target: { x: 0, z: 21 }, charge: 1 })`,
      `__a.cast('purple', { target: { x: 3, z: 18 } })`,
      `__a.cast('rasengan', { target: { x: -3, z: 22 }, charge: 1 })`,
      `__a.cast('thunder', { target: { x: 2, z: 24 }, charge: 1 })`,
      `__a.castTidal(1)`,
      `__a.castTidal(5)`,
      `__a.castTidal(9)`,
    ];
    const samples: number[] = [];
    let peak = 0;
    let i = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < 6500) {
      const cast = WAVE[i % WAVE.length];
      await wield(page, artOf(cast));
      await debug(page, `(() => { __a.teleport(0, 30); ${cast}; })()`);
      i++;
      await page.waitForTimeout(280);
      const s = await debug<{ fps: number }>(page, '__a.state()');
      samples.push(s.fps);
      peak = Math.max(peak, (await stats()).kit.active);
    }
    if (SHOTS) await sharp(await page.screenshot({ type: 'png' })).resize(1024).jpeg({ quality: 74, mozjpeg: true }).toFile(`${OUT}/stress.jpg`);
    const tail = samples.slice(5);
    const avg = tail.reduce((x, y) => x + y, 0) / Math.max(1, tail.length);
    const low = Math.min(...tail);
    if (avg >= 60) ok(`stress (Medium, fps cap off, 12 husks): ${i} arts in 6.5 s (Starfall + Purple + Rasengan + Honoikazuchi + 3 Tidal forms per 2 s), ${avg.toFixed(0)} fps average, lowest ${low.toFixed(0)}, peak ${peak} live kit layers → ${OUT}/stress.jpg`);
    else fail(`stress (Medium): ${avg.toFixed(0)} fps average (lowest ${low.toFixed(0)}), peak ${peak} layers`);
  }

  const real = errors.filter((e) => !/favicon|ERR_ABORTED/.test(e));
  if (real.length) fail(`console errors: ${real.slice(0, 3).join(' | ')}`);
} finally {
  await closeBrowser(browser);
  await preview.stop();
}
console.log(failed ? 'VFX FAIL' : 'VFX PASS');
process.exit(failed ? 1 : 0);
