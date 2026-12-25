/**
 * Headless smoke test (#2).
 *
 * Boots a production preview, enters the sandbox, casts every spell and tidal
 * form through the debug API, fails on console errors and prints a perf summary.
 * SMOKE_URL can point at an already-running server (e.g. the tailnet deploy).
 */
import { launchChromium, captureErrors, closeBrowser, debug, openGame, startPreview, waitForPlaying } from './lib/harness';
import { wield } from './lib/wield';
import { weaponAllows } from '../src/game/builds';

const SPELLS = [
  'bolt',
  'starfall',
  'nova',
  'beam',
  'mend',
  'step',
  'zoltraak',
  'purple',
  'rasengan',
  'breath',
  'cleave',
  'thunder',
  'cloister',
  'moonfang',
  'hundredfold',
  'corona',
  'cannon',
  'dawnbringer',
  // #83 blade skills.
  'flashcut',
  'stillwater',
  'petal',
  'reed',
  'shieldrush',
  'oath',
  'sunder',
  'rally',
  // #97 guards.
  'parry',
  'mirror',
  'tower',
  // #101 the Stone set.
  'upheaval',
  'boulder',
  'faultline',
  'stonebreaker',
  // #101 Storm, Gale and Solar magic.
  'chainbolt',
  'stormcloud',
  'cyclone',
  'updraft',
  'wildfire',
  // #83, #101 the other blades'.
  'undertow',
  'icicle',
  'skybolt',
  'heron',
  'windshear',
  'emberbrand',
  'thunderstep',
  'crescendo',
  'sunfall',
  'eclipsecut',
  'noon',
  'winteredge',
  // #101 Tide.
  'riptide',
  'waterprison',
  'rainfall',
  // #101 Frost.
  'icespears',
  'frostbreak',
  'glacier',
] as const;

async function main(): Promise<void> {
  const preview = await startPreview(Number(process.env.SMOKE_PORT ?? 4199));
  // Software GL by default (portable, no GPU needed; ~20 min here). SMOKE_GPU=1
  // takes the GPU route instead (`launchChromium`: WSLg, or headless GPU on native Linux).
  const gpu = process.env.SMOKE_GPU === '1';
  const browser = await launchChromium(!gpu);
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = captureErrors(page);
  let failed = false;

  try {
    // Production without ?debug=1 must not expose the API. Check this first so
    // only one WebGL game page is alive at a time (software GL is expensive).
    const clean = await browser.newPage({ viewport: { width: 640, height: 360 } });
    await clean.goto(`${preview.url}?play=1`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await clean.waitForTimeout(2000);
    const exposed = await clean.evaluate(
      () => typeof (window as unknown as { __aurelith?: unknown }).__aurelith !== 'undefined',
    );
    await clean.close();
    if (exposed) throw new Error('production build without ?debug=1 exposed window.__aurelith');
    p('production without ?debug=1: API not exposed');

    await openGame(page, preview.url, 'play=1&sandbox=1&seed=1&debug=1&mute=1');
    await waitForPlaying(page);
    await debug(page, '__a.builds.plain(true)');

    const initial = await page.evaluate(() => {
      const api = (window as unknown as { __aurelith: { state: () => unknown } }).__aurelith;
      return api.state() as {
        player: { pos: { x: number; z: number } } | null;
        seed: number;
      };
    });
    if (!initial.player) throw new Error('debug state has no player after start');
    if (initial.seed !== 1) throw new Error(`expected seed 1, got ${initial.seed}`);

    // A target for bolts and aimed arts.
    await page.evaluate(() => {
      const api = (window as unknown as { __aurelith: Record<string, (...args: unknown[]) => unknown> })
        .__aurelith;
      const state = api.state() as { player: { pos: { x: number; z: number } } };
      const px = state.player.pos.x;
      const pz = state.player.pos.z + 1;
      api.teleport(px, pz);
      api.spawnEnemy('wisp', px + 1.2, pz + 1.2);
      api.spawnEnemy('golem', px - 1.8, pz + 0.8);
      api.spawnEnemy('wisp', px, pz + 4.0);
    });
    await page.waitForTimeout(400);

    const castKinds: string[] = [];
    for (const spell of SPELLS) {
      // #85: the held weapon decides the arts.
      await wield(page, spell);
      const ok = await page.evaluate((id) => {
        const api = (window as unknown as {
          __aurelith: {
            state: () => { player: { pos: { x: number; z: number } } };
            cast: (spell: string, options: unknown) => boolean;
          };
        }).__aurelith;
        const p = api.state().player.pos;
        return api.cast(id, {
          target: { x: p.x + 7, z: p.z + 3 },
          charge: 0.8,
        });
      }, spell);
      castKinds.push(`${spell}:${ok}`);
      if (!ok) failed = true;
      if (spell === 'breath') {
        for (let i = 0; i < 11; i += 1) {
          const tidal = await page.evaluate((index) => {
            const api = (window as unknown as {
              __aurelith: { castTidal: (i: number) => boolean };
            }).__aurelith;
            return api.castTidal(index);
          }, i);
          castKinds.push(`tidal${i}:${tidal}`);
          if (!tidal) failed = true;
          await page.waitForTimeout(90);
        }
        // Leave the stance again.
        await page.evaluate(() => {
          const api = (window as unknown as { __aurelith: { cast: (s: string) => boolean } })
            .__aurelith;
          api.cast('breath');
        });
      }
      await page.waitForTimeout(140);
      // #83: one blade skill at a time: let it finish.
      await page.waitForFunction(() => !(window as unknown as { __aurelith: { blades: { state: () => { running: unknown } } } }).__aurelith.blades.state().running, undefined, { timeout: 60_000 });
    }

    // Let delayed strikes/novas/beams resolve after the cast sweep.
    await page.evaluate(async () => {
      const api = (window as unknown as {
        __aurelith: { pause: () => void; step: (n: number) => Promise<void>; resume: () => void };
      }).__aurelith;
      api.pause();
      await api.step(20);
      api.resume();
    });

    // #16: a second sweep must not leave VFX objects or materials behind. (The
    // renderer's geometry count also moves with crater terrain rebuilds here;
    // vfx:check asserts it in a controlled zone.)
    {
      type VfxStats = { geometries: number; materials: number; programs: number; vfxObjects: number };
      const settle = `(async () => { __aurelith.pause(); await __aurelith.step(240); __aurelith.resume(); const s = __aurelith.vfx.stats(); const c = __aurelith.vfx.census(); let v = 0; for (const k in c) if (/SpellVfx|vfx-/.test(k)) v += c[k]; return { ...s, vfxObjects: v }; })()`;
      const before = await debug<VfxStats>(page, settle);
      const linked = await debug<string[]>(page, '__aurelith.vfx.programs()');
      await debug(page, `(async () => {
        const a = __aurelith; a.pause();
        const bars = ${JSON.stringify((['staff', 'katana', 'longsword'] as const).map((family) => [family, SPELLS.filter((s) => s !== 'breath' && weaponAllows(s, family) && (family === 'staff' || !weaponAllows(s, 'staff')) && (family !== 'longsword' || !weaponAllows(s, 'katana')))]))};
        for (const [family, arts] of bars) for (const id of (a.builds.wield(family), arts)) {
          const p = a.state().player.pos;
          a.cast(id, { target: { x: p.x + 7, z: p.z + 3 }, charge: 0.8 });
          await a.step(30);
          while (a.blades.state().running) await a.step(5);
        }
        a.builds.wield('staff');
        a.resume();
      })()`);
      const after = await debug<VfxStats>(page, settle);
      const line = `vfx objects ${before.vfxObjects}→${after.vfxObjects}, materials ${before.materials}→${after.materials}, programs ${before.programs}→${after.programs}, geometries ${before.geometries}→${after.geometries}`;
      if (after.vfxObjects > before.vfxObjects || after.materials > before.materials || after.programs > before.programs) {
        const late = (await debug<string[]>(page, '__aurelith.vfx.programs()')).filter((q) => !linked.includes(q));
        console.error(`vfx allocation drift after a second sweep: ${line}${late.length ? `; late: ${late.join(', ')}` : ''}`);
        failed = true;
      } else console.log(`vfx: a second sweep allocates nothing that stays (${line})`);
    }

    const finalState = await page.evaluate(() => {
      const api = (window as unknown as {
        __aurelith: { state: () => { mode: string; enemies: unknown[]; player: unknown } };
      }).__aurelith;
      return api.state();
    });
    p(`cast results: ${castKinds.join(' ')}`);
    if (finalState.mode !== 'playing') throw new Error(`ended in mode ${finalState.mode}`);
    if (!finalState.player) throw new Error('lost the player during the run');

    const perf = await page.evaluate(() => {
      const api = (window as unknown as {
        __aurelith: { perf: () => Record<string, number> };
      }).__aurelith;
      return api.perf();
    });
    p(
      `perf (${gpu ? 'GPU' : 'software GL'}): ${Number(perf.fps).toFixed(1)} fps · p50 ${Number(perf.p50).toFixed(1)} ms · p95 ${Number(perf.p95).toFixed(1)} ms · draw ${perf.drawCalls} · tri ${perf.triangles}`,
    );

    const hits = await page.evaluate(() => {
      const api = (window as unknown as {
        __aurelith: {
          hits: () => {
            count: number;
            recent: Array<{
              source: string;
              weight: string;
              amount: number;
              dir: { x: number; y: number; z: number };
              point: { x: number; y: number; z: number };
            }>;
          };
        };
      }).__aurelith;
      return api.hits();
    });
    p(`hit events: ${hits.count} (last ${hits.recent.length})`);
    if (hits.count < 3) throw new Error(`event bus emitted too few hit events (${hits.count})`);

    // Damage-number pooling stress: 200 events must keep the DOM bounded.
    await page.evaluate(() => {
      const api = (window as unknown as { __aurelith: { stressHits: (n: number) => void } })
        .__aurelith;
      api.stressHits(200);
    });
    await page.waitForTimeout(250);
    const pools = await page.evaluate(() => {
      const api = (window as unknown as {
        __aurelith: { feedback: { stats: () => { hits: number } } };
      }).__aurelith;
      return {
        nodes: document.querySelectorAll('#damage-layer .damage-number').length,
        hits: api.feedback.stats().hits,
      };
    });
    p(`damage-number pool: ${pools.nodes} DOM nodes for ${pools.hits} hits`);
    if (pools.nodes > 64) throw new Error(`damage-number DOM grew to ${pools.nodes} (>64)`);
    for (const hit of hits.recent) {
      const numbers = [hit.dir.x, hit.dir.y, hit.dir.z, hit.point.x, hit.point.y, hit.point.z];
      if (!numbers.every(Number.isFinite)) throw new Error(`hit ${hit.source} has invalid dir/point`);
      if (!['light', 'medium', 'heavy', 'cataclysm'].includes(hit.weight)) {
        throw new Error(`hit ${hit.source} has invalid weight ${hit.weight}`);
      }
    }

    // ---- Shrine siege (#14) --------------------------------------------------
    // A mixed Hollow wave at the Stone of Moss, broken with real Starfalls.
    // Software GL runs a few frames a second: step the simulation instead of waiting.
    const began = await debug<boolean>(page, "__a.siege.begin('verdant')");
    await debug(page, '__a.pause()');
    const wave = await debug<{ remaining: number; kinds: string[] }>(page, '__a.siege.state()');
    if (!began || wave.remaining === 0) throw new Error('shrine siege did not begin');
    let siege = wave;
    let siegeCasts = 0;
    for (let t = 0; t < 80 && siege.remaining > 0; t++) {
      const target = await debug<{ x: number; z: number } | null>(page, '__a.siege.state().targets[0] ?? null');
      if (target) {
        await debug(page, `__a.teleport(${target.x + 6}, ${target.z + 6})`);
        await debug(page, `__a.cast('starfall', { target: { x: ${target.x}, z: ${target.z} }, charge: 1 })`);
        siegeCasts++;
      }
      await debug(page, '(async () => { await __a.step(50, { render: false }); })()');
      siege = await debug(page, '__a.siege.state()');
    }
    await debug(page, '(async () => { await __a.step(120, { render: false }); __a.resume(); })()');
    const siegeEnd = await debug<{ active: string | null; lit: string[] }>(page, '__a.siege.state()');
    p(`siege: verdant wave ${wave.kinds.join(',')} broken with ${siegeCasts} Starfalls · lit ${siegeEnd.lit.join(',')}`);
    if (!siegeEnd.lit.includes('verdant') || siegeEnd.active) throw new Error(`shrine siege did not complete: ${JSON.stringify(siegeEnd)}`);
    const siegeMode = await debug<{ mode: string }>(page, '__a.state()');
    if (siegeMode.mode !== 'playing') throw new Error(`mode after siege: ${siegeMode.mode}`);

    // ---- Settings (#9) -----------------------------------------------------
    // Every setting through the debug API, read back from the systems it
    // drives; rebinding through the real sheet; Reduce flashing; persistence.
    const SETTINGS: Array<[string, unknown, string, unknown]> = [
      ['graphics.preset', 'low', 'shadows', false],
      ['graphics.renderScale', 0.6, 'adaptive', true],
      ['graphics.adaptive', false, 'adaptive', false],
      ['graphics.shadows', 'ultra', 'shadowMap', 4096],
      ['graphics.vegetation', 0.5, 'vegetation', 0.5],
      ['graphics.viewDistance', 1.3, 'cameraFar', 3380],
      ['graphics.bloom', false, 'bloom', false],
      ['graphics.antialias', 'msaa', 'msaaSamples', 4],
      ['graphics.antialias', 'smaa', 'smaa', true],
      ['graphics.ambientOcclusion', false, 'ambientOcclusion', false],
      ['graphics.godRays', false, 'godRays', false],
      ['graphics.impactPass', false, 'impactPass', false],
      ['graphics.terrainFacets', false, 'terrainFacets', 0],
      ['graphics.debrisCap', 160, 'debrisBudget', 160],
      ['graphics.particleBudget', 0.5, 'particleBudget', 0.5],
      ['graphics.fpsCap', 60, 'fpsCap', 60],
      ['graphics.showFps', true, 'fpsChip', true],
      ['audio.muted', true, 'muted', true],
      ['controls.mouseSensitivity', 1.5, 'mouseSensitivity', 1.5],
      ['controls.invertY', true, 'invertY', true],
      ['controls.cameraDistance', 12, 'cameraDistance', 12],
      ['controls.fov', 70, 'fov', 70],
      ['controls.cameraSmoothing', 1.5, 'cameraSmoothing', 1.5],
      ['controls.cameraRecenter', false, 'cameraRecenter', false],
      ['controls.clickToMove', false, 'clickToMove', false],
      ['controls.toggleCharge', true, 'toggleCharge', true],
      ['interface.hudScale', 1.2, 'hudScale', '1.200'],
      ['interface.hudOpacity', 0.6, 'hudOpacity', '0.600'],
      ['interface.combatLog', true, 'combatLog', true],
      ['interface.mapScale', 1.3, 'mapSize', '1.300'],
      ['accessibility.shake', 0.25, 'shake', 0.25],
      ['accessibility.impactIntensity', 0.5, 'impactIntensity', 0.5],
      ['accessibility.reduceFlashing', true, 'reduceFlashes', true],
      ['accessibility.highContrastTelegraphs', true, 'highContrast', true],
    ];
    const settingResults = await debug<Array<{ path: string; got: unknown }>>(
      page,
      `(() => {
        const out = [];
        for (const [path, value, key] of ${JSON.stringify(SETTINGS)}) {
          __a.settings.set(path, value);
          out.push({ path, got: __a.settings.effects()[key] });
        }
        return out;
      })()`,
    );
    const badSettings = settingResults.filter((result, index) => {
      const expected = SETTINGS[index][3];
      return typeof expected === 'number'
        ? Math.abs(Number(result.got) - expected) > 1e-6
        : result.got !== expected;
    });
    if (badSettings.length > 0) {
      throw new Error(`settings did not apply: ${badSettings.map((b) => `${b.path}=${String(b.got)}`).join(', ')}`);
    }
    p(`settings: ${SETTINGS.length} settings applied live and read back`);

    // Damage numbers off → no new numbers; Reduce flashing → no invert/ink/crack.
    const flashes = await debug<{ numbers: number; modes: string[] }>(
      page,
      `(async () => {
        __a.settings.set('interface.damageNumbers', 'off');
        __a.settings.impacts();
        __a.pause();
        const lit = () => [...document.querySelectorAll('#damage-layer .damage-number')].filter((n) => n.style.opacity === '1').length;
        const before = lit();
        __a.stressHits(12);
        const numbers = lit() - before;
        for (const name of ['heavy', 'crit', 'cataclysm', 'finisher', 'parry']) __a.impact(name);
        await __a.step(3);
        __a.resume();
        return { numbers, modes: __a.settings.impacts() };
      })()`,
    );
    p(`settings: damage numbers off → ${flashes.numbers} new · reduce flashing impact modes ${flashes.modes.join(',') || 'none'}`);
    if (flashes.numbers > 0) throw new Error('damage numbers still spawned while off');
    if (flashes.modes.some((mode) => mode === 'invert' || mode === 'ink' || mode === 'crack')) {
      throw new Error(`reduce flashing still played ${flashes.modes.join(',')}`);
    }

    // Rebind skill slot 1 (Starfall, Q) to J through the real sheet, then reload.
    await debug(page, `(() => { __a.settings.reset(); __a.settings.open('controls'); })()`);
    await page.click('.set-key[data-bind="skill1"]');
    await page.keyboard.press('KeyJ');
    const rebound = await debug<{ key: string; chip: string }>(
      page,
      `(() => { const e = __a.settings.effects(); __a.settings.close(); return { key: e.starfallKey, chip: e.starfallChip }; })()`,
    );
    if (rebound.key !== 'KeyJ' || rebound.chip !== 'J') {
      throw new Error(`rebinding Starfall failed: ${rebound.key} / chip ${rebound.chip}`);
    }
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForPlaying(page);
    await debug(page, '__a.builds.plain(true)');
    const persisted = await debug<{ key: string; chip: string }>(
      page,
      `(() => { const e = __a.settings.effects(); return { key: e.starfallKey, chip: e.starfallChip }; })()`,
    );
    p(`settings: Starfall rebound to ${rebound.chip}; after reload ${persisted.chip}`);
    if (persisted.key !== 'KeyJ' || persisted.chip !== 'J') throw new Error('rebinding did not persist');
    await debug(page, `(() => { __a.settings.reset(); })()`);

    // ---- Training Grounds (#7) -------------------------------------------
    // A fresh page from the title screen: the button must land in the arena
    // quickly, every dummy must take hits, and the main save stays untouched.
    await page.close();
    const tpage = await browser.newPage({ viewport: { width: 960, height: 540 } });
    errors.push(...captureErrors(tpage));
    await openGame(tpage, preview.url, 'seed=1&debug=1&mute=1');
    await tpage.waitForSelector('#btn-training', { state: 'visible', timeout: 30_000 });
    const SENTINEL = JSON.stringify({ version: 1, classId: 'warrior', heroId: 'elian', level: 4 });
    await tpage.evaluate((value) => localStorage.setItem('aurelith.save.v1', value), SENTINEL);
    const entered = Date.now();
    await tpage.click('#btn-training');
    await waitForPlaying(tpage);
    await debug(tpage, '__a.builds.plain(true)');
    const entryMs = Date.now() - entered;
    const tState = await debug<{ zone: string; player: { level: number } | null }>(tpage, '__a.state()');
    p(`training: entered from title in ${entryMs} ms · zone ${tState.zone} · level ${tState.player?.level}`);
    if (tState.zone !== 'training') throw new Error(`expected training zone, got ${tState.zone}`);
    if ((tState.player?.level ?? 0) < 15) throw new Error('training hero is not fully unlocked');
    // Asset pipeline (#4): the KayKit showcase loads through AssetLoader.
    const showcase = await tpage
      .waitForFunction(() => (window as unknown as { __aurelith: { training: { showcase: () => string | null } } }).__aurelith.training.showcase(), undefined, { timeout: 30_000 })
      .then((handle) => handle.jsonValue())
      .catch(() => null);
    p(`assets: Training Grounds showcase ${showcase ? `loaded (${String(showcase)})` : 'MISSING'}`);
    if (!showcase) throw new Error('KayKit showcase did not load through AssetLoader');

    const TYPES = ['sentinel', 'runner', 'striker', 'bulwark', 'colossus', 'swarm', 'flyer'];
    const perType: string[] = [];
    for (const [index, type] of TYPES.entries()) {
      const result = await debug<{ hits: number; dummies: number }>(
        tpage,
        `(async () => {
          const t = __a.training;
          t.clear();
          t.resetStats();
          __a.teleport(0, 20);
          const x = ${index % 2 === 0 ? -4 : 4}, z = 12;
          t.spawn('${type}', x, z);
          __a.cast('starfall', { target: { x, z } });
          __a.cast('nova');
          __a.cast('beam', { target: { x, z } });
          __a.builds.wield('katana');
          __a.cast('cleave', { path: [{ x: x - 5, z }, { x: x + 5, z }] });
          __a.builds.wield('staff');
          __a.pause();
          await __a.step(70);
          __a.resume();
          const s = t.stats();
          return { hits: s.hits, dummies: s.dummies };
        })()`,
      );
      perType.push(`${type}:${result.hits}`);
      if (result.hits <= 0) throw new Error(`dummy ${type} registered no hits`);
    }
    p(`training: hits per dummy type ${perType.join(' ')}`);

    // Show hitboxes draws the true shapes.
    const shapes = await debug<string[]>(
      tpage,
      `(async () => {
        const t = __a.training;
        t.toggle('hitboxes', true);
        __a.cast('starfall', { target: { x: 0, z: 12 } });
        __a.cast('nova');
        __a.cast('beam', { target: { x: 0, z: 8 } });
        __a.builds.wield('katana');
          __a.cast('cleave', { path: [{ x: -4, z: 14 }, { x: 0, z: 13 }, { x: 4, z: 14 }] });
          __a.builds.wield('staff');
        __a.pause();
        await __a.step(55);
        __a.resume();
        const kinds = t.stats().hitboxes;
        t.toggle('hitboxes', false);
        return kinds;
      })()`,
    );
    p(`training: hitbox shapes ${shapes.join(',')}`);
    // The lance is drawn along its flight since #96: a path, like the Cleave.
    if (!['circle', 'path'].every((kind) => shapes.filter((s) => s === kind).length >= 2)) {
      throw new Error(`hitbox overlay missing shapes: ${shapes.join(',')}`);
    }

    // Reset world restores props and terrain.
    const world = await debug<{ before: { alive: number; props: number }; damaged: { alive: number; craters: number }; after: { alive: number; craters: number } }>(
      tpage,
      `(async () => {
        const t = __a.training;
        const before = t.world();
        __a.damageWorld('crater', { x: -36.5, z: -13, radius: 5 });
        __a.damageWorld('crater', { x: 35, z: 8, radius: 5 });
        __a.damageWorld('cut', { x: 20, z: 35, width: 2 });
        __a.pause();
        await __a.step(4);
        __a.resume();
        const damaged = t.world();
        t.reset();
        const after = t.world();
        return { before, damaged, after };
      })()`,
    );
    p(
      `training: props ${world.before.alive}/${world.before.props} → ${world.damaged.alive} after damage (${world.damaged.craters} craters) → ${world.after.alive} after reset (${world.after.craters} craters)`,
    );
    if (world.damaged.alive >= world.before.alive) throw new Error('world damage broke no training props');
    if (world.after.alive !== world.before.props || world.after.craters !== 0) {
      throw new Error('Reset world did not restore props and terrain');
    }

    const saveAfter = await tpage.evaluate(() => localStorage.getItem('aurelith.save.v1'));
    if (saveAfter !== SENTINEL) throw new Error('training run modified the main save');
    p('training: main save untouched');

    // ---- Locomotion and flight (#11) ------------------------------------
    // Real key events at a fixed step: run, jump, dash, then take off, bank
    // and land (flight must not regress with the new ground controller).
    await debug(tpage, `(async () => { __a.training.clear(); __a.teleport(0, 25); __a.pause(); await __a.step(5); })()`);
    await tpage.keyboard.down('KeyW');
    const ran = await debug<{ speed: number; hero: { skinned: boolean; state: string; triangles: number } }>(
      tpage,
      `(async () => { await __a.step(30); const s = __a.state(); return { ...s.locomotion, hero: s.hero }; })()`,
    );
    await tpage.keyboard.press('Space');
    const hopped = await debug<{ airborne: boolean; hero: { state: string } }>(
      tpage,
      `(async () => { await __a.step(12); const s = __a.state(); return { ...s.locomotion, hero: s.hero }; })()`,
    );
    // #10: the skinned rig is live, in budget, and the graph follows the controller.
    if (!ran.hero.skinned) throw new Error('hero is not the skinned rig (assets missing?)');
    // The anime heroes (#75) carry ~30k with outlines; the modelled weapons (#152) up to ~12k more, at no measured frame cost.
    if (ran.hero.triangles > 45_000) throw new Error(`hero over budget: ${ran.hero.triangles} triangles`);
    if (ran.hero.state !== 'loco') throw new Error(`graph state while running: ${ran.hero.state}`);
    if (hopped.hero.state !== 'air') throw new Error(`graph state while airborne: ${hopped.hero.state}`);
    console.log(`smoke: hero rig skinned · ${ran.hero.triangles} triangles · graph loco → air`);
    await tpage.keyboard.press('ShiftLeft');
    const dashed = await debug<{ dashing: boolean }>(tpage, `(async () => { await __a.step(2); return __a.state().locomotion; })()`);
    await tpage.keyboard.up('KeyW');
    await debug(tpage, `(async () => { await __a.step(60); })()`);
    if (ran.speed < 4) throw new Error(`hero did not run (speed ${ran.speed})`);
    if (!hopped.airborne) throw new Error('jump did not leave the ground');
    if (!dashed.dashing) throw new Error('dash did not trigger');
    await tpage.keyboard.press('KeyO');
    await debug(tpage, `(async () => { await __a.step(20); })()`);
    await tpage.keyboard.down('KeyW');
    await tpage.keyboard.down('KeyD');
    const banked = await debug<{ flying: boolean; pos: { x: number; z: number } }>(
      tpage,
      `(async () => { const a = __a.state().player.pos; await __a.step(60); const l = __a.state(); return { flying: l.locomotion.flying, pos: { x: l.player.pos.x - a.x, z: l.player.pos.z - a.z } }; })()`,
    );
    await tpage.keyboard.up('KeyW');
    await tpage.keyboard.up('KeyD');
    await tpage.keyboard.press('KeyO');
    const landed = await debug<{ flying: boolean; frames: number; mode: string }>(
      tpage,
      `(async () => { let f = 0; while (__a.state().locomotion.flying && f < 600) { await __a.step(10); f += 10; } const s = __a.state(); __a.resume(); return { flying: s.locomotion.flying, frames: f, mode: s.mode }; })()`,
    );
    p(
      `locomotion: run ${ran.speed.toFixed(2)} m/s · jump ✓ · dash ✓ · flight banked ${Math.hypot(banked.pos.x, banked.pos.z).toFixed(1)} m · landed after ${landed.frames} frames`,
    );
    if (!banked.flying) throw new Error('flight did not take off');
    if (Math.hypot(banked.pos.x, banked.pos.z) < 3) throw new Error('flight did not move while banking');
    if (landed.flying || landed.mode !== 'playing') throw new Error('flight did not land');

    // ---- Ability actions (#12) --------------------------------------------
    // Frost Nova's release fires from the animation; a dash during its windup
    // is refused, and the same dash cancels the recovery once the window opens.
    await debug(tpage, `(async () => { __a.pause(); await __a.step(40); __a.cast('nova'); await __a.step(1); })()`);
    await tpage.keyboard.press('ShiftLeft');
    const blocked = await debug<{ dashing: boolean; action: { id: string | null; phase: string } }>(
      tpage,
      `(async () => { await __a.step(2); const s = __a.state(); return { dashing: s.locomotion.dashing, action: s.hero.action }; })()`,
    );
    await debug(tpage, `(async () => { await __a.step(18); })()`);
    await tpage.keyboard.press('ShiftLeft');
    const cancelled = await debug<{ dashing: boolean; action: { id: string | null; phase: string } }>(
      tpage,
      `(async () => { await __a.step(2); const s = __a.state(); __a.resume(); return { dashing: s.locomotion.dashing, action: s.hero.action }; })()`,
    );
    p(`actions: nova windup blocks dash (${blocked.action.phase}) · recovery cancelled by dash (${cancelled.action.id ?? 'none'})`);
    if (blocked.dashing) throw new Error('dash cancelled an action during its windup');
    if (!cancelled.dashing) throw new Error('dash did not cancel the recovery after cancelableAfter');

    // Production without ?debug=1 must not expose the API.
    if (errors.length > 0) {
      failed = true;
      p(`console errors (${errors.length}):`);
      for (const error of errors) p(`  - ${error}`);
    }
    if (failed) process.exitCode = 1;
    else p('SMOKE PASS');
  } finally {
    await closeBrowser(browser);
    await preview.stop();
  }
}

function p(message: string): void {
  console.log(message);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  // Exit even if a stray handle (browser, preview) would keep the loop alive.
  .finally(() => process.exit(process.exitCode ?? 0));
