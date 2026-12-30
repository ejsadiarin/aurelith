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
import { RIVALS } from './lib/rivalPilots';
import { COMBOS } from '../src/training/combos';
import { PLAYSTYLES } from '../src/training/presets';

/** Nobody is held longer than this without a moment of their own (s). */
const HELD = 1.8;
/** Half a life, and what the luck of the crits adds to three tries. The thunder katana may take a little more (owner, 2026-12-27). */
const MOST = 0.57;
const ALLOWED: Record<string, number> = { thunder: 0.6 };
/** Evading hardly helps against these; known, for the owner to decide (#210). */
const KNOWN = new Set(['infinite']);
const only = (process.env.COMBOS_ONLY ?? '').split(',').filter(Boolean);
const part = /^(\d)\/(\d)$/.exec(process.env.COMBOS_PART ?? '');
const styles = PLAYSTYLES.filter((s, i) => (!only.length || only.includes(s.id)) && (!part || i % +part[2] === +part[1] - 1));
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
        const most = ALLOWED[style.id] ?? MOST;
        for (let seed = 1; seed <= 12; seed++) {
          // Three tries; too much in those may be one critical blow (24 tries of the same combo: 15 to 61 %), so then nine more.
          if (seed === 4 && tries.reduce((n, r) => n + r.taken, 0) / tries.length <= most) break;
          tries.push(await debug<Result>(page, `(async () => {
            const keys = ${JSON.stringify(combo.keys)};
            __a.setSeed(${seed * 77}); __a.rival.fresh(); __a.rival.force({ idle: true, drill: '${drill}' });
            await __a.step(${8 + seed * 13}, { render: false });
            const from = ${style.family === 'staff' || style.family === 'bow' || style.family === 'wand' ? 9 : 5.5};
            __a.rival.pilot((${RIVALS.combo})(keys, from));
            const before = __a.rival.state();
            for (let n = 0; n < 7; n++) await __a.step(60, { render: false });
            const s = __a.rival.state();
            __a.rival.pilot(null);
            const rows = s.ledgers.player.map((r) => { const o = before.ledgers.player.find((x) => x.art === r.art); return { art: r.art, damage: r.damage - (o?.damage ?? 0), hits: r.hits - (o?.hits ?? 0), casts: r.casts - (o?.casts ?? 0) }; }).filter((r) => r.casts > 0 || r.damage > 0);
            const name = (k) => (k === 'basic' ? 'bolt' : k);
            const arts = [...new Set(keys.filter((k) => !${JSON.stringify([...HARMLESS])}.includes(k)).map(name))];
            return { taken: rows.reduce((n, r) => n + r.damage, 0) / s.rival.maxHp, time: window.__combo.end - window.__combo.first, landed: arts.filter((a) => rows.some((r) => r.art === a && r.hits > 0)).length, cast: arts.length, held: window.__combo.held, from: rows.filter((r) => r.damage > 0).map((r) => r.art + ' ' + Math.round(r.damage)) };
          })()`));
        }
        const mean = (pick: (r: Result) => number): number => tries.reduce((n, r) => n + pick(r), 0) / tries.length;
        seen.push({ taken: mean((r) => r.taken), time: mean((r) => r.time), landed: mean((r) => r.landed), cast: tries[0].cast, held: Math.max(...tries.map((r) => r.held)), from: tries[0].from });
      }
      const [stand, side, dodge] = seen;
      const pct = (r: Result): string => `${Math.round(r.taken * 100)}%`;
      const most = Math.max(...seen.map((r) => r.taken));
      const held = Math.max(...seen.map((r) => r.held));
      const wrong = [stand.landed < stand.cast - 0.4 && `only ${stand.landed.toFixed(1)} of ${stand.cast} land on somebody standing`, stand.taken < 0.12 && 'hardly hurts', most > (ALLOWED[style.id] ?? MOST) && 'takes more than half a life', held > HELD && `holds for ${held.toFixed(1)} s`, !KNOWN.has(style.id) && dodge.taken > Math.max(stand.taken, side.taken) * 0.85 && 'evading does not help'].filter(Boolean);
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
