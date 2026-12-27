/**
 * Combos (#210): every combo of every playstyle against a hero who stands, one who walks from side to side and one who
 * also evades and guards what they see coming: what it takes from a full life bar, how long, how many of its skills land, how long
 * it holds somebody without a gap. Production preview, fixed steps, the duel's own rules.
 *
 *   npm run combos:check     COMBOS_ONLY=thunder,oath  COMBOS_PART=1/2  COMBOS_PORT  SMOKE_URL
 *
 * Fails when a combo does not land on somebody who stands, takes more than half a life, holds longer than `HELD`, or
 * when evading does not help at all. Prints a line per combo; `COMBOS_TABLE=1` as a table for the docs.
 */
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { CHARGE_MAX } from '../src/game/aimShapes';
import { COMBOS } from '../src/training/combos';
import { PLAYSTYLES } from '../src/training/presets';

/** Nobody is held longer than this without a moment of their own (s). */
const HELD = 1.8;
const MOST = 0.5;
const only = (process.env.COMBOS_ONLY ?? '').split(',').filter(Boolean);
const part = /^(\d)\/(\d)$/.exec(process.env.COMBOS_PART ?? '');
const styles = PLAYSTYLES.filter((s, i) => (!only.length || only.includes(s.id)) && (!part || i % +part[2] === +part[1] - 1));
/** Metres from which a skill can reach: the pilot walks there first, as anybody would. */
const REACH: Record<string, number> = { crescendo: 3.2, silence: 8.5, recoil: 4.5, nova: 4.5, cinderquake: 4.5, sunfall: 11, thunderstep: 7, flashcut: 10, skyclap: 14, swallow: 7, wake: 13, undertow: 8, icicle: 6, hallow: 3.5, sunder: 9, stormpoints: 5, tide1: 5, tide7: 6, tide10: 9, tide8: 7, tide6: 4, partingshot: 3.2, shieldrush: 6 };
/** Seconds the button is held for what has to be charged. */
const HOLD: Record<string, number> = { cannon: CHARGE_MAX.cannon * 0.45 };
/** It wets or slows; its damage is what the others make of it. */
const HARMLESS = new Set(['basic', 'skyward', 'elsewhere', 'rainfall']);
const DRILLS = ['stand', 'sidestep', 'dodge'] as const;

interface Result { taken: number; time: number; landed: number; cast: number; held: number; from: string[] }

const preview = await startPreview(Number(process.env.COMBOS_PORT ?? 4281));
const browser = await launchChromium();
let failed = 0;
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = captureErrors(page);
  await openGame(page, preview.url, 'play=1&training=1&seed=7&debug=1&mute=1&quality=low');
  await waitForPlaying(page);
  await debug(page, `(() => { __a.training.panel(false); __a.pause(); })()`);
  for (const style of styles) {
    await debug(page, `(async () => { __a.rival.stop(); __a.training.playstyle('${style.id}'); await __a.rival.start('${style.id === 'plain' ? 'oath' : 'plain'}', 'middle'); __a.rival.force({ idle: true, drill: 'stand' }); await __a.step(105, { render: false }); })()`);
    for (const combo of COMBOS[style.id] ?? []) {
      const seen: Result[] = [];
      for (const drill of DRILLS) {
        const tries: Result[] = [];
        for (const seed of [1, 2, 3]) {
          tries.push(await debug<Result>(page, `(async () => {
            const keys = ${JSON.stringify(combo.keys)}, REACH = ${JSON.stringify(REACH)}, HOLD = ${JSON.stringify(HOLD)};
            __a.setSeed(${seed * 77}); __a.rival.fresh(); __a.rival.force({ idle: true, drill: '${drill}' });
            await __a.step(${8 + seed * 13}, { render: false });
            let i = 0, t = 0, waited = 0, held = 0, run = 0, last = null, vx = 0, vz = 0, first = -1, end = -1;
            __a.rival.pilot((v) => {
              t += 1 / 60;
              const f = v.foe;
              if (last) { vx += ((f.x - last.x) * 60 - vx) * 0.1; vz += ((f.z - last.z) * 60 - vz) * 0.1; }
              last = { x: f.x, z: f.z };
              const c = (n) => Math.max(-7, Math.min(7, n)) * 0.2;
              const dx = f.x - v.x, dz = f.z - v.z, far = Math.hypot(dx, dz) || 1;
              const like = Math.min(v.basicReach * 0.75, 7);
              const want = { aimX: f.x + c(vx), aimZ: f.z + c(vz), moveX: far > like ? dx / far : 0, moveZ: far > like ? dz / far : 0 };
              if (f.doing.phase === 'reel') { run += 1 / 60; held = Math.max(held, run); } else run = 0;
              if (i >= keys.length || v.busy) return want;
              const key = keys[i];
              if (i > 0) waited += 1 / 60;
              if (key === 'basic') { if (v.basicReady && far < v.basicReach) { i++; waited = 0; return { ...want, basic: true }; } if (waited > 1.2) { i++; waited = 0; } return want; }
              if (i === 0 && far > Math.min(REACH[key] ?? 99, ${style.family === 'staff' || style.family === 'bow' || style.family === 'wand' ? 9 : 5.5})) return { ...want, moveX: dx / far, moveZ: dz / far };
              if (v.ready.includes(key) && (v.aloft || far < (REACH[key] ?? 99))) { i++; waited = 0; if (first < 0) first = t; end = t; return { ...want, press: key, hold: HOLD[key] ?? 0.05 }; }
              if (waited > 1.6) { i++; waited = 0; }
              return want;
            });
            const before = __a.rival.state();
            for (let n = 0; n < 7; n++) await __a.step(60, { render: false });
            const s = __a.rival.state();
            __a.rival.pilot(null);
            const rows = s.ledgers.player.map((r) => { const o = before.ledgers.player.find((x) => x.art === r.art); return { art: r.art, damage: r.damage - (o?.damage ?? 0), hits: r.hits - (o?.hits ?? 0), casts: r.casts - (o?.casts ?? 0) }; }).filter((r) => r.casts > 0 || r.damage > 0);
            const name = (k) => (k === 'basic' ? 'bolt' : k);
            const arts = [...new Set(keys.filter((k) => !${JSON.stringify([...HARMLESS])}.includes(k)).map(name))];
            return { taken: rows.reduce((n, r) => n + r.damage, 0) / s.rival.maxHp, time: end - first, landed: arts.filter((a) => rows.some((r) => r.art === a && r.hits > 0)).length, cast: arts.length, held, from: rows.filter((r) => r.damage > 0).map((r) => r.art + ' ' + Math.round(r.damage)) };
          })()`));
        }
        const mean = (pick: (r: Result) => number): number => tries.reduce((n, r) => n + pick(r), 0) / tries.length;
        seen.push({ taken: mean((r) => r.taken), time: mean((r) => r.time), landed: mean((r) => r.landed), cast: tries[0].cast, held: Math.max(...tries.map((r) => r.held)), from: tries[0].from });
      }
      const [stand, side, dodge] = seen;
      const pct = (r: Result): string => `${Math.round(r.taken * 100)}%`;
      const most = Math.max(...seen.map((r) => r.taken));
      const held = Math.max(...seen.map((r) => r.held));
      const wrong = [stand.landed < stand.cast - 0.4 && `only ${stand.landed.toFixed(1)} of ${stand.cast} land on somebody standing`, stand.taken < 0.12 && 'hardly hurts', most > MOST && 'takes more than half a life', held > HELD && `holds for ${held.toFixed(1)} s`, dodge.taken > stand.taken * 0.85 && 'evading does not help'].filter(Boolean);
      if (wrong.length) failed++;
      const line = `${pct(stand)} / ${pct(side)} / ${pct(dodge)} · ${stand.time.toFixed(1)} s · held ${held.toFixed(1)} s · lands ${stand.landed.toFixed(1)}/${side.landed.toFixed(1)}/${dodge.landed.toFixed(1)} of ${stand.cast}`;
      console.log(process.env.COMBOS_TABLE ? `| ${style.name} | ${combo.name} | ${combo.keys.join(' → ')} | ${pct(stand)} | ${pct(side)} | ${pct(dodge)} | ${stand.time.toFixed(1)} s | ${held.toFixed(1)} s |` : `${wrong.length ? '  ✗' : '  ✓'} ${style.id}: ${combo.name} · ${line} · ${stand.from.join(', ')}${wrong.length ? ` · ${wrong.join('; ')}` : ''}`);
    }
  }
  if (errors.length) {
    failed++;
    console.log(`  ✗ page errors: ${errors[0].slice(0, 200)}`);
  }
} finally {
  await closeBrowser(browser);
  await preview.stop();
}
console.log(failed ? `\ncombos: ${failed} to look at` : '\ncombos: all good');
process.exit(failed ? 1 : 0);
