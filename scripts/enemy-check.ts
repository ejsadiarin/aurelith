/**
 * Hollow roster check (#14), production preview, GPU:
 *  - all six kinds (plus the elite husk) spawn via __aurelith.spawnEnemy;
 *    a contact sheet of each in idle, windup, hit, falling and dissolving
 *  - no foot sliding: planted-foot drift per stance (median ≤ 5 cm) for the
 *    husk at walk and run, the vanguard and the archer run
 *  - six idle husks are out of phase (clip)
 *  - windups are readable (pose, telegraph, elite glint); a husk's windup
 *    breaks on any blow; a golem shrugs off small hits mid-windup until its
 *    poise breaks, which interrupts it and removes its telegraph
 *  - deaths dissolve with ash and a soul mote; the XP lands with the mote
 *  - at most two melee Hollows engage at once (tokens); the others circle
 *  - 30 husks on screen ≥ 60 fps (fps cap off)
 *  - a shrine siege of mixed Hollows completes through real casts
 *  - #60 (`cleave`): one real-mouse Cleave stroke across 3 husks and a wisp
 *    cuts each in two along the stroke's plane (caps within 10° of it); the
 *    halves part, then go to ash; the XP motes still land; the stroke's worst
 *    frame ≤ 50 ms (fps cap 60) with no shader linked; a survivor is scarred.
 *    Contact sheet cut → parting → lying → ash → docs/shots/60/
 *  Shots → docs/shots/14/
 *
 *   npm run enemy:check     # previews dist/ (run `npm run build` first)
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { wield } from './lib/wield';
import type { Page } from '@playwright/test';

interface Hollow { id: number; kind: string; elite: boolean; phase: string; phaseTime: number; visual: string; token: boolean; hp: number; x: number; z: number; air: number; speed: number; facing: number; dying: boolean; clip: number }
interface Fx { motes: number; ash: number; arrows: number; glints: number; hazards: number; tokens: number[] }
interface V { x: number; y: number; z: number }

const OUT = 'docs/shots/14';
const SHOTS = process.env.ENEMY_SHOTS !== '0';
const ONLY = process.env.ENEMY_ONLY?.split(',');
let failed = false;
const ok = (m: string): void => console.log(`ok   ${m}`);
const fail = (m: string): void => {
  failed = true;
  console.log(`FAIL ${m}`);
};
const median = (a: number[]): number => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.floor(s.length / 2)] : NaN;
};

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.ENEMY_PORT ?? 4194));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  const want = (name: string): boolean => !ONLY || ONLY.includes(name);
  const list = (): Promise<Hollow[]> => debug<Hollow[]>(page, '__a.hollow.list()');
  const one = async (id: number): Promise<Hollow | undefined> => (await list()).find((h) => h.id === id);
  const fx = (): Promise<Fx> => debug<Fx>(page, '__a.hollow.fx()');
  const step = (n: number): Promise<unknown> => debug(page, `__a.step(${n})`);
  const ground = (x: number, z: number): Promise<number> => debug<number>(page, `__a.terrain.heightAt(${x}, ${z})`);
  const view = (eye: V, at: V): Promise<unknown> => debug(page, `__a.camera(${JSON.stringify(eye)}, ${JSON.stringify(at)})`);
  const tile = async (): Promise<Buffer> =>
    sharp(await page.screenshot({ type: 'png', clip: { x: 400, y: 150, width: 480, height: 420 } })).resize(240, 210).png().toBuffer();

  try {
    await openGame(page, url, 'play=1&training=1&seed=5&debug=1&mute=1');
    await waitForPlaying(page, { timeout: 180_000 });
    await page.mouse.move(640, 40);
    const kit = await debug<{ loaded: boolean; clips: number; gait: Record<string, number> }>(page, '__a.hollow.kit()');
    if (kit.loaded) ok(`Hollow kit loaded: ${kit.clips} clips; gait paces ${Object.entries(kit.gait).map(([k, v]) => `${k} ${v.toFixed(2)} m/s`).join(', ')}`);
    else fail('Hollow kit did not load (procedural fallbacks in use)');
    const st = await debug<{ player: { pos: V } }>(page, '__a.state()');
    const P = st.player.pos;
    const S = { x: P.x, z: P.z + 10 };
    const gS = await ground(S.x, S.z);
    await debug(page, '__a.hollow.hold(true)');

    /* ---- 1. Roster + contact sheet ------------------------------------- */
    if (want('roster')) {
      const kinds = ['husk', 'vanguard', 'archer', 'flyer', 'wisp', 'golem', 'warden'];
      const rows: Buffer[][] = [];
      const seen: string[] = [];
      await debug(page, '__a.pause()');
      for (const kind of kinds) {
        const id = await debug<number>(page, `__a.spawnEnemy('${kind}', ${S.x}, ${S.z})`);
        await step(40);
        const h = (await one(id))!;
        seen.push(h.elite ? 'vanguard' : h.kind);
        const tall = kind === 'warden' ? 6 : kind === 'golem' ? 2.4 : 1.9;
        const far = kind === 'warden' ? 13 : kind === 'golem' ? 6.5 : 5;
        const y = gS + h.air + tall * 0.5;
        const fx0 = Math.sin(h.facing);
        const fz0 = Math.cos(h.facing);
        // Three-quarter view from in front of it.
        const eye = { x: h.x + fx0 * far + fz0 * far * 0.45, y: y + tall * 0.25, z: h.z + fz0 * far - fx0 * far * 0.45 };
        const cam = (): Promise<unknown> => view(eye, { x: h.x, y, z: h.z });
        await cam();
        await step(2);
        const row: Buffer[] = [];
        row.push(await tile());
        await debug(page, `__a.hollow.force(${id}, 'windup')`);
        const windup = kind === 'warden' || kind === 'golem' ? 0.85 : kind === 'vanguard' ? 0.95 : kind === 'archer' ? 0.9 : kind === 'flyer' ? 0.65 : kind === 'wisp' ? 0.45 : 0.55;
        await step(Math.round(windup * 60 * 0.8));
        await cam();
        await step(1);
        row.push(await tile());
        await step(Math.round(windup * 60 * 0.5));
        await debug(page, `__a.hollow.hit(${id}, 1, 0.5, ${-fx0}, ${-fz0})`);
        await step(7);
        await cam();
        await step(1);
        row.push(await tile());
        await debug(page, `__a.hollow.hit(${id}, 999999, 1.2, ${-fx0}, ${-fz0})`);
        await step(22);
        row.push(await tile());
        await step(40);
        row.push(await tile());
        rows.push(row);
        await step(60);
        await debug(page, `__a.hollow.hold(true)`);
      }
      await debug(page, '__a.resume()');
      const all = ['husk', 'vanguard', 'archer', 'flyer', 'wisp', 'golem', 'warden'].every((k) => seen.includes(k));
      if (all) ok(`all six kinds (+ the elite vanguard) spawn via spawnEnemy: ${seen.join(', ')}`);
      else fail(`roster: spawned ${seen.join(', ')}`);
      if (SHOTS) {
        const composites = rows.flatMap((row, r) => row.map((input, c) => ({ input, left: c * 240, top: r * 210 })));
        await sharp({ create: { width: 240 * 5, height: 210 * rows.length, channels: 3, background: '#1b1a22' } })
          .composite(composites)
          .jpeg({ quality: 72, mozjpeg: true })
          .toFile(`${OUT}/contact-sheet.jpg`);
        ok(`contact sheet: rows ${kinds.join(' / ')}; columns idle · windup · hit · falling · dissolving → ${OUT}/contact-sheet.jpg`);
      }
    }

    /* ---- 2. Foot sliding ---------------------------------------------- */
    if (want('feet')) {
      const runs: Array<[string, number]> = [
        ['husk', 0.5],
        ['husk', 3.1],
        ['vanguard', 2.7],
        ['archer', 3],
      ];
      for (const [kind, speed] of runs) {
        const id = await debug<number>(page, `__a.spawnEnemy('${kind}', ${S.x - 12}, ${S.z})`);
        await step(10);
        await debug(page, `__a.hollow.drive(${id}, ${S.x + 14}, ${S.z}, ${speed})`);
        await debug(page, '__a.pause()');
        const frames: Array<{ feet: V[]; speed: number; x: number; z: number }> = [];
        // A slow walker takes few steps, and one of them may be the long one round a corner (`STRIDE` in Enemies.ts).
        const n = Math.min(speed < 1 ? 900 : 480, Math.round((22 / speed) * 60));
        for (let i = 0; i < n; i++) {
          // Each foot over the ground right under it: on a slope, or among the dents the roster leaves, one low spot would hide every other step.
          const { feet, h } = await debug<{ feet: V[]; h?: Hollow }>(page, `(async () => { await __a.step(1); return { feet: __a.hollow.feet(${id}).map((f) => ({ x: f.x, y: f.y - __a.terrain.heightAt(f.x, f.z), z: f.z })), h: __a.hollow.list().find((e) => e.id === ${id}) }; })()`);
          frames.push({ feet, speed: h?.speed ?? 0, x: h?.x ?? 0, z: h?.z ?? 0 });
        }
        await debug(page, '__a.resume()');
        // Stances: runs of frames where a foot is in ground contact (within
        // 2.5 cm of its lowest height); drift = its travel over the stance's
        // middle 60 % (heel-strike and toe-off trimmed, as in #11).
        // It starts against the rim of the circle and has to come off it (#256): the feet count from its first metre on; one that stays stuck has none.
        const free = frames.findIndex((fr) => Math.hypot(fr.x - frames[0].x, fr.z - frames[0].z) > 1);
        const from = free < 0 ? frames.length : Math.max(20, free);
        const drifts: number[] = [];
        for (let f = 0; f < 2; f++) {
          // Not the very lowest: in the one long step round a corner the body dips for some frames, and no ordinary step would count beside that.
          const heights = frames.slice(from).map((fr) => fr.feet[f].y).sort((p, q) => p - q);
          const low = heights[Math.floor(heights.length / 20)] ?? 0;
          let start = -1;
          for (let i = from; i <= frames.length; i++) {
            const down = i < frames.length && frames[i].feet[f].y < low + 0.025 && frames[i].speed > 0.1;
            if (down && start < 0) start = i;
            if (!down && start >= 0) {
              const len = i - start;
              const a = start + Math.floor(len * 0.2);
              const b = start + Math.ceil(len * 0.8) - 1;
              if (len >= 3 && b > a && i < frames.length) {
                drifts.push(Math.hypot(frames[b].feet[f].x - frames[a].feet[f].x, frames[b].feet[f].z - frames[a].feet[f].z));
              }
              start = -1;
            }
          }
        }
        const m = median(drifts);
        const label = `${kind} at ${speed} m/s`;
        if (drifts.length >= 3 && m <= 0.05) ok(`no foot sliding: ${label}: median planted drift ${(m * 100).toFixed(1)} cm over ${drifts.length} stances`);
        else fail(`foot sliding: ${label}: median ${(m * 100).toFixed(1)} cm over ${drifts.length} stances (${drifts.map((v) => (v * 100).toFixed(1)).join(' ')}; came off the rim after ${free} frames)`);
        await debug(page, `__a.hollow.hit(${id}, 999999, 0)`);
        await page.waitForTimeout(1800);
      }
    }

    /* ---- 3. Desync ------------------------------------------------------ */
    if (want('desync')) {
      const ids: number[] = [];
      for (let i = 0; i < 6; i++) ids.push(await debug<number>(page, `__a.spawnEnemy('husk', ${S.x - 6 + i * 2.4}, ${S.z})`));
      await page.waitForTimeout(1500);
      const phases = (await list()).filter((h) => ids.includes(h.id)).map((h) => h.clip).sort((a, b) => a - b);
      let minGap = 1;
      for (let i = 0; i < phases.length; i++) minGap = Math.min(minGap, (phases[(i + 1) % phases.length] - phases[i] + 1) % 1);
      const spread = phases[phases.length - 1] - phases[0];
      if (spread > 0.3 && phases.length === 6) ok(`six idle husks out of phase: idle-loop phases ${phases.map((p) => p.toFixed(2)).join(' ')} (spread ${spread.toFixed(2)}, closest pair ${minGap.toFixed(3)})`);
      else fail(`desync: phases ${phases.join(' ')}`);
      if (SHOTS) {
        await view({ x: S.x, y: gS + 2.2, z: S.z + 9 }, { x: S.x, y: gS + 1, z: S.z });
        const frames: Buffer[] = [];
        await debug(page, '__a.pause()');
        for (let i = 0; i < 24; i++) {
          await step(5);
          frames.push(await sharp(await page.screenshot({ type: 'png', clip: { x: 200, y: 160, width: 880, height: 420 } })).resize(440).png().toBuffer());
        }
        await debug(page, '__a.resume()');
        await sharp(frames, { join: { animated: true } }).webp({ quality: 55, delay: 83, loop: 0 }).toFile(`${OUT}/idle-desync.webp`);
        ok(`clip: six idle husks → ${OUT}/idle-desync.webp`);
      }
      for (const id of ids) await debug(page, `__a.hollow.hit(${id}, 999999, 0)`);
      await page.waitForTimeout(2200);
    }

    /* ---- 4. Windups and interrupts ------------------------------------- */
    if (want('windup')) {
      const husk = await debug<number>(page, `__a.spawnEnemy('husk', ${S.x}, ${S.z})`);
      await page.waitForTimeout(300);
      await debug(page, '__a.pause()');
      await debug(page, `__a.hollow.force(${husk}, 'windup')`);
      await step(12);
      const before = await one(husk);
      await debug(page, `__a.hollow.hit(${husk}, 1, 0.05)`);
      await step(2);
      const after = await one(husk);
      if (before?.visual === 'windup' && after?.phase === 'recover') ok('a husk winds up (windup pose) and any blow breaks it: INTERRUPTED → recover');
      else fail(`husk interrupt: before ${before?.visual}, after ${after?.phase}`);
      await debug(page, `__a.hollow.hit(${husk}, 999999, 0)`);

      const golem = await debug<number>(page, `__a.spawnEnemy('golem', ${S.x}, ${S.z})`);
      await step(20);
      // A real windup (with its ground ring): let it engage the hero beside it.
      await debug(page, `__a.hollow.hold(false)`);
      await debug(page, `__a.teleport(${S.x}, ${S.z - 2})`);
      let g = await one(golem);
      for (let i = 0; i < 240 && g && g.phase !== 'windup'; i++) {
        await step(1);
        g = await one(golem);
      }
      await step(6);
      const f0 = await fx();
      await debug(page, `__a.hollow.hit(${golem}, 1, 0.05)`);
      await step(2);
      const g1 = await one(golem);
      await debug(page, `__a.hollow.hit(${golem}, 1, 1.2)`);
      await step(1);
      await debug(page, `__a.hollow.hit(${golem}, 1, 1.2)`);
      await step(2);
      const g2 = await one(golem);
      const f2 = await fx();
      if (SHOTS) {
        await view({ x: S.x + 5, y: gS + 4, z: S.z - 7 }, { x: S.x, y: gS + 1, z: S.z - 1 });
      }
      if (f0.hazards >= 1 && f0.glints >= 1 && g1?.phase === 'windup' && g2?.phase === 'recover' && f2.hazards === 0) {
        ok(`golem windup: ground telegraph + "!" glint (${f0.hazards} ring, ${f0.glints} glint); a light blow is shrugged off (still ${g1.phase}); two cataclysm blows break its poise → ${g2.phase}, telegraph gone`);
      } else fail(`golem interrupt: fx ${JSON.stringify(f0)}, after light ${g1?.phase}, after break ${g2?.phase}, hazards ${f2.hazards}`);
      await debug(page, '__a.resume()');
      await debug(page, `__a.hollow.hit(${golem}, 999999, 0)`);
      await debug(page, `__a.teleport(${P.x}, ${P.z})`);
      await debug(page, '__a.hollow.hold(true)');
      await page.waitForTimeout(2200);

      // A real golem windup, shot mid-fill.
      if (SHOTS) {
        const g3 = await debug<number>(page, `__a.spawnEnemy('golem', ${S.x}, ${S.z})`);
        await debug(page, `__a.hollow.hold(false)`);
        await debug(page, `__a.teleport(${S.x + 1}, ${S.z - 2.4})`);
        await debug(page, '__a.pause()');
        let h = await one(g3);
        for (let i = 0; i < 300 && h && !(h.phase === 'windup' && h.phaseTime > 0.5); i++) {
          await step(1);
          h = await one(g3);
        }
        await view({ x: S.x + 6.5, y: gS + 4.2, z: S.z - 6.5 }, { x: S.x, y: gS + 1.2, z: S.z - 1 });
        await step(1);
        const png = await page.screenshot({ type: 'png' });
        await sharp(png).resize(1024).jpeg({ quality: 76, mozjpeg: true }).toFile(`${OUT}/golem-windup.jpg`);
        await debug(page, '__a.resume()');
        await debug(page, `__a.hollow.hit(${g3}, 999999, 0)`);
        await debug(page, `__a.teleport(${P.x}, ${P.z})`);
        await debug(page, '__a.hollow.hold(true)');
        await page.waitForTimeout(2200);
        ok(`shot: golem windup with the filling telegraph → ${OUT}/golem-windup.jpg`);
      }
    }

    /* ---- 5. Death: dissolve, ash, soul mote, XP on arrival ------------- */
    if (want('death')) {
      await debug(page, '__a.clearCamera()');
      const id = await debug<number>(page, `__a.spawnEnemy('vanguard', ${P.x + 1}, ${P.z + 6})`);
      await page.waitForTimeout(600);
      const xp0 = await debug<{ player: { xp: number; level: number } }>(page, '__a.state()');
      await debug(page, '__a.pause()');
      await debug(page, `__a.hollow.hit(${id}, 999999, 1.2, 0, 1)`);
      await step(3);
      const f1 = await fx();
      // Ash comes off at random, about one ember every few frames: look for a sixth of a second.
      for (let i = 0; i < 10 && f1.ash === 0; i++) {
        await step(1);
        f1.ash = (await fx()).ash;
      }
      const xp1 = await debug<{ player: { xp: number; level: number } }>(page, '__a.state()');
      await step(55);
      if (SHOTS) {
        await view({ x: P.x + 4.5, y: P.y + 2.6, z: P.z + 9.5 }, { x: P.x + 1, y: P.y + 1, z: P.z + 6.5 });
        await step(1);
        await sharp(await page.screenshot({ type: 'png' })).resize(1024).jpeg({ quality: 76, mozjpeg: true }).toFile(`${OUT}/dissolve.jpg`);
      }
      let motes = (await fx()).motes;
      let frames = 0;
      while (motes > 0 && frames < 300) {
        await step(5);
        frames += 5;
        motes = (await fx()).motes;
      }
      await debug(page, '__a.resume()');
      const xp2 = await debug<{ player: { xp: number; level: number } }>(page, '__a.state()');
      const deferred = xp1.player.xp === xp0.player.xp && xp1.player.level === xp0.player.level;
      const landed = xp2.player.xp !== xp0.player.xp || xp2.player.level !== xp0.player.level;
      if (f1.motes >= 1 && f1.ash > 0 && deferred && landed && motes === 0) ok(`death: ${f1.ash} ash embers and a soul mote rise; XP waits for the mote (unchanged at death), lands ~${((58 + frames) / 60).toFixed(1)} s later (${xp0.player.xp} → ${xp2.player.xp}) → ${OUT}/dissolve.jpg`);
      else fail(`death fx ${JSON.stringify(f1)}, xp ${xp0.player.xp} → ${xp1.player.xp} → ${xp2.player.xp}, motes left ${motes}`);
      await debug(page, '__a.clearCamera()');
    }

    /* ---- 6. Tokens: two engage, the rest circle ------------------------ */
    if (want('tokens')) {
      const ids: number[] = [];
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        ids.push(await debug<number>(page, `__a.spawnEnemy('husk', ${P.x + Math.cos(a) * 9}, ${P.z + Math.sin(a) * 9})`));
      }
      await debug(page, '__a.hollow.hold(false)');
      let maxEngaged = 0;
      let circling = 0;
      for (let t = 0; t < 12; t++) {
        await page.waitForTimeout(400);
        const hs = (await list()).filter((h) => ids.includes(h.id) && !h.dying);
        const engaged = hs.filter((h) => h.phase === 'approach' || h.phase === 'windup' || h.phase === 'attack').length;
        maxEngaged = Math.max(maxEngaged, engaged);
        circling = Math.max(circling, hs.filter((h) => h.phase === 'circle').length);
      }
      if (SHOTS) {
        await view({ x: P.x + 8, y: P.y + 9, z: P.z + 12 }, { x: P.x, y: P.y + 0.8, z: P.z });
        await page.waitForTimeout(300);
        await sharp(await page.screenshot({ type: 'png' })).resize(1024).jpeg({ quality: 76, mozjpeg: true }).toFile(`${OUT}/mob-tokens.jpg`);
        await debug(page, '__a.clearCamera()');
      }
      if (maxEngaged <= 2 && circling >= 4) ok(`melee tokens: at most ${maxEngaged} of 7 husks engage at once, up to ${circling} circle → ${OUT}/mob-tokens.jpg`);
      else fail(`tokens: max engaged ${maxEngaged}, circling ${circling}`);
      await debug(page, '__a.hollow.hold(true)');
      for (const id of ids) await debug(page, `__a.hollow.hit(${id}, 999999, 0)`);
      await page.waitForTimeout(2400);
    }

    /* ---- 7. 30 husks ----------------------------------------------------- */
    if (want('perf')) {
      await debug(page, "__a.settings.set('graphics.fpsCap', 0)");
      await debug(page, '__a.clearCamera()');
      const ids: number[] = [];
      for (let i = 0; i < 30; i++) {
        const a = (i / 30) * Math.PI * 2;
        const r = 7 + (i % 3) * 5;
        ids.push(await debug<number>(page, `__a.spawnEnemy('husk', ${P.x + Math.cos(a) * r}, ${P.z + 4 + Math.sin(a) * r})`));
      }
      await debug(page, '__a.hollow.hold(false)');
      await page.waitForTimeout(3000);
      const samples: number[] = [];
      let draws = 0;
      for (let i = 0; i < 8; i++) {
        await page.waitForTimeout(500);
        const s = await debug<{ fps: number; drawCalls: number }>(page, '__a.state()');
        samples.push(s.fps);
        draws = Math.max(draws, s.drawCalls);
      }
      const alive = (await list()).filter((h) => ids.includes(h.id) && !h.dying).length;
      if (SHOTS) await sharp(await page.screenshot({ type: 'png' })).resize(1024).jpeg({ quality: 76, mozjpeg: true }).toFile(`${OUT}/thirty-husks.jpg`);
      const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
      if (avg >= 60 && alive >= 28) ok(`30 husks on screen (fps cap off): ${avg.toFixed(0)} fps average, lowest ${Math.min(...samples).toFixed(0)}, ${draws} draw calls → ${OUT}/thirty-husks.jpg`);
      else fail(`30 husks: ${avg.toFixed(0)} fps (alive ${alive})`);
      await debug(page, '__a.hollow.hold(true)');
      for (const id of ids) await debug(page, `__a.hollow.hit(${id}, 999999, 0)`);
      await debug(page, "__a.settings.set('graphics.fpsCap', 60)");
      await page.waitForTimeout(2500);
    }

    /* ---- 8. #60: a Cleave stroke cuts Hollow in two ----------------------- */
    if (want('cleave')) await cleaveSection(page, url);

    /* ---- 9. A shrine siege through real casts --------------------------- */
    if (want('siege')) {
      await openGame(page, url, 'play=1&sandbox=1&seed=5&debug=1&mute=1');
      await waitForPlaying(page, { timeout: 180_000 });
      await page.mouse.move(640, 40);
      const began = await debug<boolean>(page, "__a.siege.begin('verdant')");
      const s0 = await debug<{ active: string | null; remaining: number; kinds: string[] }>(page, '__a.siege.state()');
      const at = await debug<{ x: number; z: number }>(page, "__a.siege.at('verdant')");
      await page.waitForTimeout(1500);
      if (SHOTS) {
        const gy = await ground(at.x, at.z);
        await view({ x: at.x + 12, y: gy + 7, z: at.z + 13 }, { x: at.x, y: gy + 1, z: at.z });
        await page.waitForTimeout(400);
        await sharp(await page.screenshot({ type: 'png' })).resize(1024).jpeg({ quality: 76, mozjpeg: true }).toFile(`${OUT}/siege.jpg`);
        await debug(page, '__a.clearCamera()');
      }
      let s = s0;
      let casts = 0;
      for (let t = 0; t < 80 && s.remaining > 0; t++) {
        const target = (await debug<{ targets: Array<{ x: number; z: number }> }>(page, '__a.siege.state()')).targets[0];
        if (target) {
          await debug(page, `__a.teleport(${target.x + 6}, ${target.z + 6})`);
          await debug(page, `__a.cast('starfall', { target: { x: ${target.x}, z: ${target.z} }, charge: 1 })`);
          casts++;
        }
        await page.waitForTimeout(700);
        s = await debug(page, '__a.siege.state()');
      }
      await page.waitForTimeout(1500);
      const end = await debug<{ active: string | null; lit: string[]; remaining: number }>(page, '__a.siege.state()');
      const mode = await debug<{ mode: string }>(page, '__a.state()');
      const mixed = new Set(s0.kinds).size >= 3;
      if (began && mixed && end.lit.includes('verdant') && end.active === null && mode.mode === 'playing') ok(`shrine siege (verdant): ${s0.remaining} mixed Hollows (${s0.kinds.join(', ')}) broken with ${casts} Starfalls; the Stone of Moss is lit → ${OUT}/siege.jpg`);
      else fail(`siege: began ${began}, kinds ${s0.kinds.join(',')}, end ${JSON.stringify(end)}, mode ${mode.mode}`);
    }
  } catch (error) {
    failed = true;
    console.error(error);
  } finally {
    if (errors.length > 0) fail(`console errors: ${errors.slice(0, 3).join(' | ')}`);
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(failed ? 'ENEMY FAIL' : 'ENEMY PASS');
  process.exit(failed ? 1 : 0);
}

const OUT60 = 'docs/shots/60';

interface Piece { x: number; y: number; z: number; interior: string }
interface LooseCut { normal: V; capTilt: number[]; ms: number }

/** #60: draw a real-mouse Cleave stroke from (x0, y0) to (x1, y1) and wait for its cut to land. */
async function stroke(page: Page, x0: number, y0: number, x1: number, y1: number, before?: () => Promise<void>): Promise<{ severed?: number } | null> {
  await wield(page, 'cleave');
  // (Cleave is an Ultimate since #106: T, with a full gauge.)
  await debug(page, "(() => { __a.aim.free(true); __a.ultimate.set('cleave'); __a.ultimate.fill(); })()");
  await page.keyboard.press('KeyT');
  await page.waitForTimeout(150);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= 24; i++) await page.mouse.move(x0 + ((x1 - x0) * i) / 24, y0 + ((y1 - y0) * i) / 24);
  await before?.();
  await page.mouse.up();
  for (let i = 0; i < 120; i++) {
    const s = await debug<{ severed?: number } | null>(page, '__a.aim.cleave()');
    if (s?.severed !== undefined) return s;
    await page.waitForTimeout(16);
  }
  return null;
}

async function cleaveSection(page: Page, url: string): Promise<void> {
  mkdirSync(OUT60, { recursive: true });
  // Count shader links, and time each frame's own work (the rAF callback:
  // simulation, cuts, render submission), which rAF gaps can't show: they snap
  // to whole display refreshes. An init script runs on the next load.
  await page.addInitScript(`{
    window.__links = 0;
    const link = WebGL2RenderingContext.prototype.linkProgram;
    WebGL2RenderingContext.prototype.linkProgram = function (p) { window.__links++; return link.call(this, p); };
    window.__work = null;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => raf((t) => {
      if (!window.__work) return cb(t);
      const t0 = performance.now();
      cb(t);
      window.__work.push([t0, performance.now() - t0]);
    });
  }`);
  await openGame(page, url, 'play=1&training=1&seed=5&debug=1&mute=1');
  await waitForPlaying(page, { timeout: 180_000 });
  await page.mouse.move(640, 40);
  for (const t of ['godMode', 'noCooldowns', 'infiniteFocus']) await debug(page, `__a.training.toggle("${t}", true)`);
  await debug(page, '__a.hollow.hold(true)');
  await debug(page, "__a.settings.set('graphics.fpsCap', 60)");
  const P = (await debug<{ player: { pos: V } }>(page, '__a.state()')).player.pos;
  const hollow = async (): Promise<Piece[]> => (await debug<Piece[]>(page, '__a.slices.pieces()')).filter((p) => p.interior === 'hollow');
  const list = (): Promise<Hollow[]> => debug<Hollow[]>(page, '__a.hollow.list()');
  const ground = (x: number, z: number): Promise<number> => debug<number>(page, `__a.terrain.heightAt(${x}, ${z})`);

  // Three husks and a wisp in a row ahead of the hero (the camera looks down -z).
  const kinds = ['husk', 'husk', 'wisp', 'husk'];
  const ids: number[] = [];
  for (let i = 0; i < kinds.length; i++) ids.push(await debug<number>(page, `__a.spawnEnemy('${kinds[i]}', ${P.x - 4.5 + i * 3}, ${P.z - 9})`));
  await page.waitForTimeout(1500);
  const row = (await list()).filter((h) => ids.includes(h.id));
  const ends: Array<{ clientX: number; clientY: number }> = [];
  for (const h of [row[0], row[row.length - 1]]) ends.push(await debug(page, `__a.aim.project(${h.x}, ${(await ground(h.x, h.z)) + 0.9}, ${h.z})`));
  const xp0 = (await debug<{ player: { xp: number; level: number } }>(page, '__a.state()')).player;
  let links0 = 0;
  let t0 = 0;
  const cut = await stroke(page, ends[0].clientX - 90, ends[0].clientY - 25, ends[1].clientX + 90, ends[1].clientY + 25, async () => {
    t0 = await page.evaluate<number>('window.__work = []; performance.now()');
    links0 = await debug<number>(page, 'window.__links');
  });
  await page.waitForTimeout(150);
  const early = await hollow();
  await page.waitForTimeout(600);
  const later = await hollow();
  // The stroke: its release, the four cuts a frame apart, the halves' first falls (1 s).
  const work = ((await page.evaluate('window.__work')) as Array<[number, number]>).filter(([t]) => t - t0 < 1000);
  await page.evaluate('window.__work = null');
  const links = (await debug<number>(page, 'window.__links')) - links0;
  const loose = (await debug<LooseCut[]>(page, '__a.slices.loose()')).slice(-4);
  const worst = Math.max(...work.map(([, ms]) => ms));
  const top = [...work].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t, ms]) => `${ms.toFixed(1)} ms at +${((t - t0) / 1000).toFixed(2)} s`);
  // Halves are made in pairs (above, below): each pair comes apart (moves
  // relative to each other; the top may fall past the bottom, so not a distance).
  const gaps: number[] = [];
  for (let i = 0; i + 1 < Math.min(early.length, later.length); i += 2) {
    const rx = later[i].x - later[i + 1].x - (early[i].x - early[i + 1].x);
    const ry = later[i].y - later[i + 1].y - (early[i].y - early[i + 1].y);
    const rz = later[i].z - later[i + 1].z - (early[i].z - early[i + 1].z);
    gaps.push(Math.hypot(rx, ry, rz));
  }
  const tilt = Math.max(...loose.flatMap((c) => c.capTilt));
  if (cut?.severed === 4 && later.length === 8 && loose.length === 4 && tilt < 10)
    ok(`cleave cut: one stroke cuts 3 husks and a wisp in two (8 halves); caps within ${tilt.toFixed(3)}° of the stroke plane; ${loose.map((c) => c.ms.toFixed(1)).join(' / ')} ms per body`);
  else fail(`cleave cut: severed ${cut?.severed}, halves ${later.length}, cuts ${loose.length}, cap tilt ${tilt.toFixed(2)}°`);
  if (gaps.length === 4 && gaps.every((g) => g > 0.15)) ok(`cleave halves part: the halves of each body move ${gaps.map((g) => g.toFixed(2)).join(' / ')} m relative to each other in 0.6 s`);
  else fail(`cleave halves part: ${gaps.map((g) => g.toFixed(2)).join(' / ')} m`);
  if (worst <= 50 && links === 0) ok(`cleave frame: the stroke's worst frame does ${worst.toFixed(1)} ms of work (≤ 50; fps cap 60; top ${top.join(', ')}), ${links} shaders linked`);
  else fail(`cleave frame: worst frame work ${worst.toFixed(1)} ms (≤ 50; top ${top.join(', ')}), ${links} shaders linked during the stroke`);
  // Ash: the halves dissolve (2.4 s), and the souls still carry the XP home.
  let motes = 1;
  for (let i = 0; i < 40 && motes > 0; i++) {
    await page.waitForTimeout(150);
    motes = (await debug<Fx>(page, '__a.hollow.fx()')).motes;
  }
  await page.waitForTimeout(Math.max(0, 3200 - 750));
  const left = (await hollow()).length;
  const xp1 = (await debug<{ player: { xp: number; level: number } }>(page, '__a.state()')).player;
  const gained = xp1.xp !== xp0.xp || xp1.level !== xp0.level;
  if (left === 0 && motes === 0 && gained) ok(`cleave ash: the halves go to ash within 3.2 s; the soul motes land the XP (${xp0.xp} → ${xp1.xp})`);
  else fail(`cleave ash: ${left} halves left, ${motes} motes in flight, xp ${xp0.xp} → ${xp1.xp}`);

  // A survivor (the Warden takes the blow) wears a scar along the line.
  const golem = await debug<number>(page, `__a.spawnEnemy('warden', ${P.x}, ${P.z - 14})`);
  // Since #107 Cleave is an Ultimate and fells a fresh Warden: this one is hardier.
  await debug(page, `__a.hollow.toughen(${golem}, 200000)`);
  await page.waitForTimeout(1200);
  const g = (await list()).find((h) => h.id === golem)!;
  const gp = await debug<{ clientX: number; clientY: number }>(page, `__a.aim.project(${g.x}, ${(await ground(g.x, g.z)) + 2.6}, ${g.z})`);
  await stroke(page, gp.clientX - 160, gp.clientY + 30, gp.clientX + 160, gp.clientY - 30);
  await page.waitForTimeout(100);
  const scarred = await debug<{ scars: number; alive: boolean }>(page, `({ scars: __a.hollow.scars(), alive: __a.hollow.list().some((h) => h.id === ${golem} && h.hp > 0) })`);
  if (scarred.alive && scarred.scars >= 1) ok(`cleave scar: the Warden survives the stroke and wears ${scarred.scars} glowing scar along the line`);
  else fail(`cleave scar: ${JSON.stringify(scarred)}`);
  await debug(page, `__a.hollow.hit(${golem}, 9999999, 0)`);
  await page.waitForTimeout(2500);

  // Contact sheet at 0.3×, close up: cut · parting · lying · ash.
  if (SHOTS) {
    await debug(page, '__a.hollow.hold(true)');
    const id = await debug<number>(page, `__a.spawnEnemy('husk', ${P.x + 3}, ${P.z - 6})`);
    await page.waitForTimeout(1500);
    const h = (await list()).find((x) => x.id === id)!;
    const gy = await ground(h.x, h.z);
    await debug(page, `__a.camera({ x: ${h.x + 3.6}, y: ${gy + 2.2}, z: ${h.z + 3.9} }, { x: ${h.x}, y: ${gy + 0.6}, z: ${h.z} })`);
    await page.waitForTimeout(300);
    const at = await debug<{ clientX: number; clientY: number }>(page, `__a.aim.project(${h.x}, ${gy + 0.95}, ${h.z})`);
    await debug(page, '__a.setTimeScale(0.3)');
    const tiles: Buffer[] = [];
    const tile = async (): Promise<Buffer> =>
      sharp(await page.screenshot({ type: 'png', clip: { x: Math.max(0, at.clientX - 260), y: Math.max(0, at.clientY - 230), width: 520, height: 400 } }))
        .resize(300, 230)
        .png()
        .toBuffer();
    await stroke(page, at.clientX - 230, at.clientY - 60, at.clientX + 230, at.clientY + 70);
    for (const wait of [90, 600, 1400, 4800]) {
      await page.waitForTimeout(wait);
      tiles.push(await tile());
    }
    await debug(page, '__a.setTimeScale(1)');
    await debug(page, '__a.clearCamera()');
    await sharp({ create: { width: 300 * tiles.length, height: 230, channels: 3, background: '#1b1a22' } })
      .composite(tiles.map((input, i) => ({ input, left: i * 300, top: 0 })))
      .jpeg({ quality: 78, mozjpeg: true })
      .toFile(`${OUT60}/cut-sheet.jpg`);
    ok(`cleave contact sheet: cut · parting · lying · ash → ${OUT60}/cut-sheet.jpg`);
  }
}

void main();
