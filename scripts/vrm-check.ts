/**
 * VRM heroes (#75), on a production preview and the GPU:
 *
 *  - the default rig downloads no VRM and no three-vrm chunk;
 *  - `?rig=vrm` plays every art, all eleven Tidal forms, both ultimates, the
 *    dodge, the parry, flight, a hit and a death with no console error, for
 *    both heroes, and shows the VRM throughout;
 *  - planted feet stay put (≤ 3 cm median drift) at walk, jog and sprint;
 *  - the face blinks, bears down on a cast and shuts its eyes in death;
 *  - without the `.vrm` files the current hero stands in;
 *  - contact sheets → docs/shots/75/: the look beside the current hero, and
 *    the arts in play;
 *  - fps with and without the VRM at the same spot.
 *
 *   npm run vrm:check      (VRM_PORT=4310, VRM_ONLY=play,feet,face,fallback,lazy,sheet,actions,fps, VRM_SHOTS=0)
 */
import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import sharp from 'sharp';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { wield } from './lib/wield';

const OUT = 'docs/shots/75';
const SHOTS = process.env.VRM_SHOTS !== '0';
const ONLY = process.env.VRM_ONLY?.split(',') ?? null;
const want = (name: string): boolean => !ONLY || ONLY.includes(name);

const ARTS = ['bolt', 'starfall', 'nova', 'beam', 'mend', 'step', 'zoltraak', 'purple', 'rasengan', 'cleave', 'thunder', 'cloister', 'moonfang', 'hundredfold', 'corona', 'cannon', 'dawnbringer', 'chains', 'zolring', 'gravity', 'flashcut', 'stillwater', 'petal', 'reed', 'shieldrush', 'oath', 'sunder', 'rally', 'parry', 'mirror', 'tower', 'upheaval', 'boulder', 'faultline', 'stonebreaker', 'riptide', 'waterprison', 'rainfall', 'icespears', 'frostbreak', 'glacier', 'chainbolt', 'stormcloud', 'cyclone', 'updraft', 'wildfire'];
const HEROES = ['seraphine', 'elian'] as const;
const CLASSES = ['mage', 'warrior', 'ranger'] as const;

interface HeroState {
  vrm: boolean;
  skinned: boolean;
  hero: string;
  state: string;
  triangles: number;
  springMs: number;
  feet: { l: number[]; r: number[]; clearance: number[]; ball: number[] };
  face: { mood: string; blink: number; angry: number; sad: number; happy: number } | null;
}

let failed = false;
const ok = (message: string): void => console.log(`vrm: ${message}`);
const fail = (message: string): void => {
  failed = true;
  console.log(`FAIL ${message}`);
};

const hero = (page: Page): Promise<HeroState> => debug<HeroState>(page, '__a.state().hero');
const step = (page: Page, n: number, render = true): Promise<unknown> => debug(page, `(async () => { await __a.step(${n}${render ? '' : ', { render: false }'}); })()`);

/** Everything but the canvas disappears, so shots show the character. */
async function hideUi(page: Page): Promise<void> {
  await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #game-root canvas { visibility: visible !important; }' });
}

async function training(page: Page, url: string, query: string): Promise<void> {
  await openGame(page, url, `play=1&training=1&seed=5&debug=1&mute=1&${query}`);
  await waitForPlaying(page, { timeout: 120_000 });
  await debug(page, `(async () => {
    for (const t of ['noCooldowns', 'infiniteFocus', 'godMode', 'freezeDummies']) __a.training.toggle(t, true);
    __a.training.clear();
    __a.teleport(0, 30);
    __a.arts.face(Math.PI);
    __a.pause();
    await __a.step(30);
  })()`);
}

const label = (text: string, width: number): Buffer =>
  Buffer.from(`<svg width="${width}" height="22"><rect width="${width}" height="22" fill="#000b"/><text x="7" y="15" font-size="12.5" font-family="sans-serif" fill="#fff">${text}</text></svg>`);

async function grid(tiles: Buffer[], columns: number, file: string, quality = 80): Promise<void> {
  const { width = 1, height = 1 } = await sharp(tiles[0]).metadata();
  const rows = Math.ceil(tiles.length / columns);
  const image = await sharp({ create: { width: width * columns, height: height * rows, channels: 3, background: '#0c1a1b' } })
    .composite(tiles.map((input, i) => ({ input, left: (i % columns) * width, top: Math.floor(i / columns) * height })))
    .png()
    .toBuffer();
  let q = quality;
  let out = await sharp(image).jpeg({ quality: q, mozjpeg: true }).toBuffer();
  while (out.length > 295_000 && q > 45) {
    q -= 5;
    out = await sharp(image).jpeg({ quality: q, mozjpeg: true }).toBuffer();
  }
  await sharp(out).toFile(file);
  ok(`${file} (${(out.length / 1024).toFixed(0)} KB)`);
}

/** Camera around the hero: angle 0 looks at the face, 180 at the back. */
const orbit = (angle: number, distance: number, height: number, lookAt: number): string => `(() => {
  const p = __a.state().player.pos;
  const a = ${Math.PI} + ${(angle * Math.PI) / 180};
  __a.camera({ x: p.x + Math.sin(a) * ${distance}, y: p.y + ${height}, z: p.z + Math.cos(a) * ${distance} }, { x: p.x, y: p.y + ${lookAt}, z: p.z });
})()`;

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.VRM_PORT ?? 4310));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  try {
    /* ---- the default rig stays light ------------------------------------ */
    if (want('lazy')) {
      const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
      const wanted: string[] = [];
      page.on('request', (request) => {
        if (/\.vrm|three-vrm|models\/vrm/.test(request.url())) wanted.push(request.url());
      });
      await training(page, url, 'class=mage&rig=classic');
      const h = await hero(page);
      if (wanted.length === 0 && h.skinned && !h.vrm) ok('?rig=classic requests no VRM file or three-vrm chunk');
      else fail(`classic rig: vrm ${h.vrm}, requested ${wanted.join(', ') || 'nothing'}`);
      await page.close();
    }

    /* ---- missing files ---------------------------------------------------- */
    if (want('fallback')) {
      const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
      const errors = captureErrors(page);
      await page.route('**/*.vrm', (route) => route.fulfill({ status: 404, body: 'gone' }));
      await training(page, url, 'rig=vrm');
      const h = await hero(page);
      const real = errors.filter((e) => !/404/.test(e));
      if (!h.vrm && h.skinned && real.length === 0) ok('without the .vrm files the current hero stands in');
      else fail(`fallback: vrm ${h.vrm} skinned ${h.skinned} errors ${real.join(' | ')}`);
      await page.close();
    }

    /* ---- everything the hero can do ---------------------------------------- */
    if (want('play')) {
      for (const who of HEROES) {
        const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
        const errors = captureErrors(page);
        await training(page, url, `rig=vrm&hero=${who}`);
        const refused: string[] = [];
        for (const classId of CLASSES) {
          await debug(page, `(async () => { __a.resume(); __a.start({ training: true, classId: '${classId}', hero: '${who}' }); })()`);
          await waitForPlaying(page);
          await debug(page, `(async () => { for (const t of ['noCooldowns', 'infiniteFocus', 'godMode']) __a.training.toggle(t, true); __a.training.clear(); __a.teleport(0, 30); __a.pause(); await __a.step(10); __a.training.spawn('sentinel', 3, 26); })()`);
          // Weapons and basics differ per class; the arts only once.
          for (const art of classId === 'mage' ? ARTS : ['cleave', 'moonfang']) {
            await wield(page, art);
            const cast = await debug<boolean>(page, `(() => { const p = __a.state().player.pos; return __a.cast('${art}', { target: { x: p.x + 6, z: p.z - 6 }, charge: 0.8 }); })()`);
            if (!cast) refused.push(`${classId}:${art}`);
            await step(page, 50);
            // #83: one blade skill at a time.
            for (let i = 0; i < 30 && (await debug<{ running: unknown }>(page, '__a.blades.state()')).running; i++) await step(page, 5);
          }
          // Back to the outfit's own weapon for the verbs and basics.
          await debug(page, `__a.builds.wield('${classId === 'mage' ? 'staff' : classId === 'warrior' ? 'longsword' : 'bow'}')`);
          await debug(page, '__a.verbs.dodge(1, 0)');
          await step(page, 40);
          await debug(page, '__a.verbs.parry()');
          await step(page, 40);
          for (let i = 0; i < 4; i++) {
            await debug(page, '__a.verbs.press()');
            await step(page, 24);
          }
        }
        await debug(page, `(async () => { __a.resume(); __a.start({ training: true, classId: 'mage', hero: '${who}' }); })()`);
        await waitForPlaying(page);
        await debug(page, `(async () => { for (const t of ['noCooldowns', 'infiniteFocus', 'godMode']) __a.training.toggle(t, true); __a.teleport(0, 30); __a.pause(); await __a.step(10); })()`);
        await wield(page, 'breath');
        await debug(page, "__a.cast('breath')");
        await step(page, 30);
        for (let i = 0; i < 11; i++) {
          if (!(await debug<boolean>(page, `__a.castTidal(${i})`))) refused.push(`tidal${i}`);
          await step(page, 45);
        }
        await debug(page, "__a.cast('breath')");
        await step(page, 30);
        for (const id of ['sanctum', 'requiem']) {
          await wield(page, id);
          await debug(page, `(__a.ultimate.set('${id}'), __a.ultimate.fill(), __a.ultimate.cast())`);
          await step(page, 240);
        }
        // Flight with the real key.
        await page.keyboard.press('KeyO');
        await step(page, 60);
        const flying = (await hero(page)).state;
        await page.keyboard.press('KeyO');
        await step(page, 90);
        const h = await hero(page);
        if (refused.length > 0) fail(`${who}: refused ${refused.join(', ')}`);
        if (flying !== 'flight') fail(`${who}: flight showed "${flying}"`);
        if (!h.vrm) fail(`${who}: lost the VRM`);
        if (errors.length > 0) fail(`${who}: console errors: ${errors.slice(0, 4).join(' | ')}`);
        if (refused.length === 0 && flying === 'flight' && h.vrm && errors.length === 0) {
          ok(`${who}: ${ARTS.length} arts, 11 Tidal forms, 2 ultimates, 3 class kits, dodge, parry and flight without an error (${h.triangles} triangles, springs ${h.springMs.toFixed(2)} ms)`);
        }
        await page.close();
      }

      // A real hit and a real death, in the sandbox (Training can't kill).
      const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
      const errors = captureErrors(page);
      await openGame(page, url, 'play=1&sandbox=1&seed=1&debug=1&mute=1&rig=vrm');
      await waitForPlaying(page);
      await debug(page, `(async () => { __a.pause(); const p = __a.state().player.pos; __a.spawnEnemy('golem', p.x + 1.6, p.z); __a.inventory.hurt(1); })()`);
      let state = '';
      for (let i = 0; i < 40 && state !== 'death'; i++) {
        await step(page, 20, false);
        state = (await hero(page)).state;
      }
      await step(page, 60);
      const dead = await hero(page);
      if (state === 'death' && dead.face?.mood === 'dead' && dead.face.blink > 0.8 && errors.length === 0) ok('a golem kills the hero: the death state plays and the eyes close');
      else fail(`death: state ${state}, face ${JSON.stringify(dead.face)}, errors ${errors.join(' | ')}`);
      await page.close();
    }

    /* ---- feet ------------------------------------------------------------- */
    if (want('feet')) {
      const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
      await training(page, url, 'rig=vrm');
      for (const [gait, keys] of [['walk', ['ControlLeft', 'KeyW']], ['jog', ['KeyW']], ['sprint', ['ShiftLeft', 'KeyW']]] as const) {
        await debug(page, `(async () => { __a.teleport(0, 34); await __a.step(20, { render: false }); })()`);
        for (const key of keys) await page.keyboard.down(key);
        await step(page, 50, false);
        const drift = await debug<number[]>(page, `(async () => {
          const out = []; const start = [null, null]; const last = [null, null];
          for (let i = 0; i < 150; i++) {
            await __a.step(1, { render: false });
            const f = __a.state().hero.feet;
            [f.l, f.r].forEach((at, side) => {
              const planted = f.ball[side] < 0.012;
              if (planted) { start[side] ??= at; last[side] = at; }
              else if (start[side]) { out.push(Math.hypot(last[side][0] - start[side][0], last[side][2] - start[side][2])); start[side] = null; }
            });
          }
          return out;
        })()`);
        for (const key of [...keys].reverse()) await page.keyboard.up(key);
        const sorted = [...drift].sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length / 2)] ?? NaN;
        if (sorted.length >= 3 && median <= 0.03) ok(`${gait}: planted feet drift ${(median * 100).toFixed(1)} cm median over ${sorted.length} stances`);
        else fail(`${gait}: drift ${(median * 100).toFixed(1)} cm median over ${sorted.length} stances`);
      }
      await page.close();
    }

    /* ---- face -------------------------------------------------------------- */
    if (want('face')) {
      const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
      await training(page, url, 'rig=vrm');
      const samples = await debug<number[]>(page, `(async () => { const out = []; for (let i = 0; i < 480; i++) { await __a.step(1, { render: false }); out.push(__a.state().hero.face.blink); } return out; })()`);
      const blinks = samples.filter((v, i) => v > 0.6 && (samples[i - 1] ?? 0) <= 0.6).length;
      if (blinks >= 1 && blinks <= 8 && samples.filter((v) => v < 0.05).length > 380) ok(`${blinks} blinks in 8 s, eyes open the rest of the time`);
      else fail(`blinking: ${blinks} in 8 s`);
      await debug(page, `__a.cast('starfall', { target: { x: 4, z: 22 }, charge: 0.5 })`);
      const angry = await debug<number>(page, `(async () => { let m = 0; for (let i = 0; i < 40; i++) { await __a.step(1, { render: false }); m = Math.max(m, __a.state().hero.face.angry); } return m; })()`);
      if (angry > 0.3) ok(`a cast shows on the face (brows ${angry.toFixed(2)})`);
      else fail(`a cast left the face at ${angry.toFixed(2)}`);
      await page.close();
    }

    /* ---- the look, beside the current hero ------------------------------------ */
    if (want('sheet') && SHOTS) {
      const VIEWS: Array<[string, number, number, number, number]> = [
        ['front', 8, 3.0, 1.15, 0.95],
        ['three-quarter', 48, 3.0, 1.25, 0.95],
        ['back', 176, 3.0, 1.35, 0.95],
        ['close', 24, 1.05, 1.62, 1.5],
      ];
      for (const who of HEROES) {
        const tiles: Buffer[] = [];
        for (const rig of ['rig=classic', 'rig=vrm']) {
          const page = await browser.newPage({ viewport: { width: 640, height: 720 } });
          await training(page, url, `hero=${who}&class=mage&${rig}`);
          await hideUi(page);
          for (const [name, angle, distance, height, lookAt] of VIEWS) {
            await debug(page, orbit(angle, distance, height, lookAt));
            await step(page, 40);
            const png = await page.screenshot({ type: 'png' });
            tiles.push(await sharp(png).resize(400, 450).composite([{ input: label(`${rig ? 'VRM' : 'current'} · ${who} · ${name}`, 400), top: 0, left: 0 }]).png().toBuffer());
          }
          await page.close();
        }
        await grid(tiles, VIEWS.length, `${OUT}/look-${who}.jpg`, 84);
      }
      // Every class kit, front and back.
      const tiles: Buffer[] = [];
      for (const who of HEROES) {
        const page = await browser.newPage({ viewport: { width: 640, height: 720 } });
        await training(page, url, `rig=vrm&hero=${who}`);
        await hideUi(page);
        for (const classId of CLASSES) {
          await debug(page, `(async () => { __a.resume(); __a.start({ training: true, classId: '${classId}', hero: '${who}' }); })()`);
          await waitForPlaying(page);
          await debug(page, `(async () => { __a.training.clear(); __a.teleport(0, 30); __a.arts.face(Math.PI); __a.pause(); await __a.step(40); })()`);
          for (const angle of [28, 208]) {
            await debug(page, orbit(angle, 3.1, 1.3, 0.92));
            await step(page, 20);
            tiles.push(await sharp(await page.screenshot({ type: 'png' })).resize(320, 360).composite([{ input: label(`${who} · ${classId}`, 320), top: 0, left: 0 }]).png().toBuffer());
          }
        }
        await page.close();
      }
      await grid(tiles, 6, `${OUT}/classes.jpg`, 82);
    }

    /* ---- in play ---------------------------------------------------------------- */
    if (want('actions') && SHOTS) {
      const page = await browser.newPage({ viewport: { width: 960, height: 640 } });
      const tiles: Buffer[] = [];
      const shoot = async (name: string): Promise<void> => {
        tiles.push(await sharp(await page.screenshot({ type: 'png' })).resize(480, 320).composite([{ input: label(name, 480), top: 0, left: 0 }]).png().toBuffer());
      };
      const begin = async (who: string, classId: string): Promise<void> => {
        await training(page, url, `rig=vrm&hero=${who}&class=${classId}`);
        await debug(page, "__a.training.spawn('sentinel', 0, 24)");
        await hideUi(page);
        // Impact frames are a full-screen grade: this sheet is about the pose.
        await debug(page, "__a.settings.set('graphics.impactPass', false)");
        await step(page, 5);
      };
      /** An unscarred arena, facing the dummy. */
      const fresh = async (z = 30): Promise<void> => {
        await debug(page, `(() => { __a.training.reset(); __a.teleport(0, ${z}); __a.arts.face(Math.PI); })()`);
        await step(page, 50);
      };
      const cast = async (name: string, art: string, frames: number, angle: number, distance = 3.8): Promise<void> => {
        await wield(page, art);
        await fresh();
        await debug(page, orbit(angle, distance, 1.7, 1.05));
        await debug(page, art.startsWith('tidal') ? `__a.castTidal(${art.slice(5)})` : `__a.cast('${art}', { target: { x: 0, z: 24 }, charge: 0.8 })`);
        await step(page, frames);
        await shoot(name);
        await step(page, 60);
      };
      await begin('seraphine', 'mage');
      await cast('Starfall', 'starfall', 18, 35);
      await cast('Zoltraak', 'zoltraak', 7, 55);
      await cast('Hollow Purple, gathering', 'purple', 22, 40);
      await cast('Dawnmend', 'mend', 22, 30);
      await wield(page, 'breath');
      await debug(page, "__a.cast('breath')");
      await step(page, 40);
      await cast('Tidal form 1', 'tidal0', 12, 50);
      await cast('Tidal form 4', 'tidal3', 16, 40);
      await debug(page, "__a.cast('breath')");
      await cast('Convergence', 'zolring', 50, 25, 5);
      await step(page, 900, false);
      await fresh();
      await debug(page, '__a.clearCamera()');
      await page.keyboard.down('KeyW');
      await step(page, 40);
      await shoot('running, game camera');
      await debug(page, orbit(140, 3.6, 1.5, 1.05));
      await step(page, 2);
      await shoot('running');
      await page.keyboard.press('Space');
      await step(page, 14);
      await debug(page, orbit(60, 3.6, 1.2, 1));
      await step(page, 2);
      await shoot('jump');
      await page.keyboard.up('KeyW');
      await step(page, 60);
      await fresh();
      await page.keyboard.press('KeyO');
      await step(page, 50);
      await debug(page, orbit(35, 3.8, 0.9, 1));
      await step(page, 10);
      await shoot('flight');
      await begin('elian', 'warrior');
      await cast('Cleave', 'cleave', 9, 60);
      await cast('Moonfang Crescent', 'moonfang', 9, 120);
      await fresh(26.4);
      for (let i = 0; i < 4; i++) {
        await debug(page, orbit(70, 3.8, 1.5, 1));
        await debug(page, '__a.verbs.press()');
        await step(page, 9);
        if (i === 0 || i === 2) await shoot(`Sunblade combo ${i + 1}`);
        await step(page, 16);
      }
      await fresh();
      await debug(page, '__a.verbs.dodge(0, -1)');
      await step(page, 7);
      await debug(page, orbit(110, 4.4, 1.5, 0.9));
      await step(page, 1);
      await shoot('dodge with afterimages');
      await page.close();
      await grid(tiles, 4, `${OUT}/actions.jpg`, 80);
    }

    /* ---- cost ------------------------------------------------------------------- */
    if (want('fps')) {
      const measure = async (query: string): Promise<{ fps: number; p95: number; draw: number }> => {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        await openGame(page, url, `play=1&seed=5&debug=1&mute=1&${query}`);
        await waitForPlaying(page);
        await debug(page, "__a.settings.set('graphics.adaptive', false)");
        await page.waitForTimeout(6000);
        const perf = await debug<{ fps: number; p50: number; p95: number; drawCalls: number }>(page, '__a.perf()');
        await page.close();
        return { fps: 1000 / perf.p50, p95: perf.p95, draw: perf.drawCalls };
      };
      const a = await measure('rig=classic');
      const b = await measure('rig=vrm');
      const a2 = await measure('rig=classic');
      const b2 = await measure('rig=vrm');
      const show = (m: { fps: number; p95: number; draw: number }): string => `${m.fps.toFixed(0)} fps (p95 ${m.p95.toFixed(1)} ms, ${m.draw} draws)`;
      ok(`start of the valley, 1440×900: current ${show(a)} / ${show(a2)} · VRM ${show(b)} / ${show(b2)}`);
      // The anime hero may cost at most 0.7 ms a frame over the classic rig (#75).
      // Best against best: whatever else the machine does only ever makes a run slower. (The mean of two said
      // anything from -1.05 to 1.45 ms for one and the same build.)
      const extra = 1000 / Math.max(b.fps, b2.fps) - 1000 / Math.max(a.fps, a2.fps);
      if (extra > 0.7) fail(`VRM costs ${extra.toFixed(2)} ms a frame over the classic rig (budget 0.7)`);
      else ok(`VRM costs ${extra.toFixed(2)} ms a frame over the classic rig`);
      if (Math.max(b.fps, b2.fps) < 60) fail(`VRM under 60 fps: ${b.fps.toFixed(0)}`);
    }
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(failed ? 'VRM CHECK FAIL' : 'VRM CHECK PASS');
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
