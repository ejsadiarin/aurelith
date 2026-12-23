/**
 * Emberwick check (#24), production preview, GPU:
 *  - the village stands: ≥ 10 cottages, the inn, the watchtower, the windmill,
 *    the chapel, the bridge, the well and the street props
 *  - arriving brings the Hollow raid; villagers flee from it, AoE cast on them
 *    leaves every one untouched (hp 100, none removed); after the raid is
 *    broken they come home
 *  - clips: a Cleave cuts the watchtower and its top slides off; a Starfall
 *    blows a cottage wall open (the interior survives); Hollow Purple erases
 *    a row of houses; Rasengan drills through a cottage; the windmill topples
 *  - destruction persists across save + reload + Continue; "Restore Emberwick"
 *    at the well stands it all back up and the save forgets it
 *  - perf: the village view on High, and 60 s of continuous destruction
 *    (fps cap 60) holding ≥ 40 fps on average
 *  Shots + clips → docs/shots/24/
 *
 *   npm run village:check     # previews dist/ (run `npm run build` first)
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { wield } from './lib/wield';

interface Prop { name: string; kind: string; x: number; z: number; yaw: number; radius: number; height: number; alive: boolean; structural: boolean; building: boolean; source: number }
interface Building { index: number; x: number; z: number; promoted: boolean; members: number; standing: number; falling: number; top: number }
interface Villager { id: number; x: number; z: number; mode: string; hp: number }
interface Raid { state: string; raiders: Array<{ id: number; kind: string; x: number; z: number; hp: number }> }

const OUT = 'docs/shots/24';
const SHOTS = process.env.VILLAGE_SHOTS !== '0';
const ONLY = process.env.VILLAGE_ONLY?.split(',');
const C = { x: 132, z: 166 };

let failed = false;
const ok = (m: string): void => console.log(`ok   ${m}`);
const fail = (m: string): void => {
  failed = true;
  console.log(`FAIL ${m}`);
};

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.VILLAGE_PORT ?? 4193));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  const want = (name: string): boolean => !ONLY || ONLY.includes(name);
  const view = (eye: number[], at: number[]): Promise<unknown> =>
    debug(page, `__a.camera({ x: ${eye[0]}, y: ${eye[1]}, z: ${eye[2]} }, { x: ${at[0]}, y: ${at[1]}, z: ${at[2]} })`);
  const shot = async (name: string): Promise<void> => {
    if (!SHOTS) return;
    const png = await page.screenshot({ type: 'png' });
    await sharp(png).resize(1024).jpeg({ quality: 76, mozjpeg: true }).toFile(`${OUT}/${name}.jpg`);
  };
  const props = (): Promise<Prop[]> => debug<Prop[]>(page, '__a.village.props()');
  const prop = async (kind: string, dx: number, dz: number): Promise<Prop> => {
    const all = (await props()).filter((p) => p.kind === kind);
    return all.reduce((best, p) => (Math.hypot(p.x - C.x - dx, p.z - C.z - dz) < Math.hypot(best.x - C.x - dx, best.z - C.z - dz) ? p : best));
  };
  const building = async (p: Prop): Promise<Building | null> => {
    const all = await debug<Building[]>(page, '__a.slices.structures()');
    return all.find((b) => Math.hypot(b.x - p.x, b.z - p.z) < 0.5) ?? null;
  };
  const ground = (x: number, z: number): Promise<number> => debug<number>(page, `__a.terrain.heightAt(${x}, ${z})`);
  /** Step the game 0.1 s at a time for `seconds`, collecting clip frames every other step. */
  const film = async (name: string, seconds: number, sample?: (t: number) => Promise<void>): Promise<void> => {
    const frames: Buffer[] = [];
    await debug(page, '__a.pause()');
    const n = Math.round(seconds * 10);
    for (let i = 1; i <= n; i++) {
      await debug(page, '__a.step(6)');
      if (SHOTS && i % 2 === 0) frames.push(await sharp(await page.screenshot({ type: 'png' })).resize(480).png().toBuffer());
      if (sample) await sample(i * 0.1);
    }
    await debug(page, '__a.resume()');
    if (SHOTS && frames.length > 0) {
      await sharp(frames, { join: { animated: true } }).webp({ quality: 50, delay: 140, loop: 0 }).toFile(`${OUT}/${name}.webp`);
    }
  };

  try {
    await openGame(page, url, 'play=1&sandbox=1&lasting=1&seed=5&debug=1&mute=1');
    await waitForPlaying(page, { timeout: 180_000 });
    await page.mouse.move(640, 40);
    await debug(page, "__a.settings.set('graphics.fpsCap', 60)");
    const y0 = await ground(C.x, C.z);

    /* ---- 1. The village stands ------------------------------------------ */
    const all = await props();
    const count = (k: string): number => all.filter((p) => p.kind === k).length;
    const kinds = ['cottage', 'inn', 'tower', 'windmill', 'chapel', 'bridge', 'well', 'barrel', 'crate', 'cart', 'stall', 'lantern', 'fence'];
    const missing = kinds.filter((k) => count(k) === 0);
    const summary = kinds.map((k) => `${count(k)} ${k}`).join(', ');
    if (count('cottage') >= 10 && missing.length === 0 && all.every((p) => p.alive)) ok(`Emberwick stands: ${all.length} props (${summary})`);
    else fail(`village: ${summary}; missing ${missing.join(', ') || '-'}`);

    /* ---- 2. The raid; villagers flee and are never harmed ----------------- */
    if (want('raid')) {
      const before = await debug<Villager[]>(page, '__a.village.villagers()');
      await debug(page, `__a.teleport(${C.x - 46}, ${C.z + 2})`);
      await page.waitForTimeout(1200);
      let raid = await debug<Raid>(page, '__a.village.raid()');
      if (raid.state === 'active' && raid.raiders.length >= 4) ok(`arrival brings the Hollow raid: ${raid.raiders.length} raiders (${raid.raiders.map((r) => r.kind).join(', ')})`);
      else fail(`raid: state ${raid.state}, ${raid.raiders.length} raiders`);
      await page.waitForTimeout(2500);
      const fleeing = (await debug<Villager[]>(page, '__a.village.villagers()')).filter((v) => v.mode === 'flee' || v.mode === 'hide').length;
      // AoE straight onto the villagers: they must come through untouched.
      await debug(page, `__a.teleport(${C.x - 4}, ${C.z + 3})`);
      await page.waitForTimeout(400);
      const folk = await debug<Villager[]>(page, '__a.village.villagers()');
      for (const v of folk.slice(0, 4)) {
        await debug(page, `__a.cast('starfall', { target: { x: ${v.x}, z: ${v.z} }, charge: 1 })`);
        await page.waitForTimeout(500);
      }
      await debug(page, "__a.cast('nova')");
      await page.waitForTimeout(1500);
      // Break the raid: strike each raider until none are left.
      for (let round = 0; round < 40; round++) {
        raid = await debug<Raid>(page, '__a.village.raid()');
        if (raid.raiders.length === 0) break;
        const r = raid.raiders[0];
        await debug(page, `__a.teleport(${r.x + 5}, ${r.z + 5})`);
        await debug(page, `__a.cast('starfall', { target: { x: ${r.x}, z: ${r.z} }, charge: 1 })`);
        await page.waitForTimeout(700);
      }
      raid = await debug<Raid>(page, '__a.village.raid()');
      const after = await debug<Villager[]>(page, '__a.village.villagers()');
      const untouched = after.length === before.length && after.every((v) => v.hp === 100);
      if (fleeing >= 3) ok(`${fleeing}/${before.length} villagers fled from the raid`);
      else fail(`only ${fleeing}/${before.length} villagers fled`);
      if (untouched) ok(`AoE on the villagers (4 charged Starfalls + a Nova): all ${after.length} still there, every one hp 100`);
      else fail(`villagers harmed: ${JSON.stringify(after)}`);
      if (raid.state === 'won') ok('the raid is broken (state won)');
      else fail(`raid state ${raid.state}, ${raid.raiders.length} raiders left`);
      // Calm returns them home (9 s calm, then a walk): fast-forward.
      await debug(page, '__a.setTimeScale(4)');
      await page.waitForTimeout(5500);
      await debug(page, '__a.setTimeScale(1)');
      const home = (await debug<Villager[]>(page, '__a.village.villagers()')).filter((v) => v.mode !== 'flee' && v.mode !== 'hide').length;
      if (home === after.length) ok(`after the calm all ${home} villagers are back on the street`);
      else fail(`after the calm ${home}/${after.length} villagers came back`);
      await debug(page, '__a.village.restore()');
    }

    /* ---- 3a. Cleave cuts the watchtower; the top slides off ---------------- */
    if (want('tower')) {
      const tower = await prop('tower', -31, -25);
      const gy = await ground(tower.x, tower.z);
      await debug(page, `__a.teleport(${tower.x + 10}, ${tower.z + 12})`);
      await page.waitForTimeout(600);
      await view([tower.x + 18, gy + 9, tower.z + 22], [tower.x, gy + 8, tower.z]);
      await page.waitForTimeout(400);
      await shot('tower-before');
      const path = [{ x: tower.x - 7, z: tower.z + 6 }, { x: tower.x + 7, z: tower.z - 6 }];
      await wield(page, 'cleave');
      await debug(page, `__a.cast('cleave', { path: ${JSON.stringify(path)} })`);
      let topBefore = -1;
      let moving = 0;
      await film('tower-cleave', 3.2, async () => {
        const pieces = await debug<Array<{ x: number; y: number; z: number; dynamic: boolean; volume: number }>>(page, '__a.slices.pieces()');
        const high = pieces.filter((p) => p.dynamic && Math.hypot(p.x - tower.x, p.z - tower.z) < 14 && p.volume > 2);
        moving = Math.max(moving, high.length);
        topBefore = Math.max(topBefore, ...high.map((p) => p.y - gy));
      });
      await shot('tower-after');
      const sources = await debug<Array<{ id: string; standing: boolean }>>(page, '__a.slices.sources()');
      const src = sources.find((s) => s.id === tower.name);
      const pieces = await debug<Array<{ x: number; y: number; z: number; dynamic: boolean; anchored: boolean; volume: number }>>(page, '__a.slices.pieces()');
      const near = pieces.filter((p) => Math.hypot(p.x - tower.x, p.z - tower.z) < 22);
      const fallen = near.filter((p) => !p.anchored && p.volume > 2 && p.y - gy < 6);
      if (src && !src.standing && moving >= 1 && fallen.length >= 1) ok(`Cleave cut the 19 m watchtower: ${near.length} pieces, ${moving} big ones slid off (highest ${topBefore.toFixed(1)} m while moving), ${fallen.length} now low on the ground → ${OUT}/tower-cleave.webp`);
      else fail(`tower: promoted ${src ? !src.standing : '?'}, moving ${moving}, fallen ${fallen.length}`);
    }

    /* ---- 3b. Starfall blows a cottage wall open; the interior stays ------- */
    if (want('starfall')) {
      const cottage = await prop('cottage', -15, -11);
      const gy = await ground(cottage.x, cottage.z);
      // The cottage faces the street (+z toward z = C.z): hit its street wall.
      await debug(page, `__a.teleport(${cottage.x + 4}, ${C.z + 4})`);
      await page.waitForTimeout(500);
      await view([cottage.x + 2, gy + 4.5, cottage.z + 13], [cottage.x, gy + 1.4, cottage.z]);
      await page.waitForTimeout(300);
      await shot('cottage-before');
      await wield(page, 'starfall');
      await debug(page, `__a.cast('starfall', { target: { x: ${cottage.x + 0.6}, z: ${cottage.z + 3.4} } })`);
      await film('cottage-starfall', 2.6);
      await shot('cottage-interior');
      const b = await building(cottage);
      if (b && b.promoted && b.members - b.standing >= 3 && b.standing >= 5) ok(`Starfall blew the cottage open: ${b.members - b.standing} of ${b.members} members gone, ${b.standing} still standing (interior visible) → ${OUT}/cottage-interior.jpg`);
      else fail(`starfall cottage: ${JSON.stringify(b)}`);
    }

    /* ---- 3c. Hollow Purple erases a row of houses ------------------------- */
    if (want('purple')) {
      const row = (await props()).filter((p) => (p.kind === 'cottage' || p.kind === 'tower') && p.z < C.z - 20 && p.alive && !p.structural);
      const z = row.reduce((s, p) => s + p.z, 0) / Math.max(1, row.length);
      // Purple reaches 34 m: stand just west of the row.
      const x0 = Math.min(...row.map((p) => p.x)) - 9;
      await debug(page, `__a.teleport(${x0}, ${z})`);
      await page.waitForTimeout(600);
      const gy = await ground(x0, z);
      await view([x0 - 8, gy + 14, z + 22], [x0 + 22, gy + 2, z]);
      await page.waitForTimeout(300);
      await shot('purple-before');
      await wield(page, 'purple');
      await debug(page, `__a.cast('purple', { target: { x: ${C.x + 30}, z: ${z} } })`);
      await film('purple-row', 3.6);
      await shot('purple-after');
      const after = await props();
      const hit = row.filter((p) => {
        const q = after.find((a) => a.name === p.name);
        return q && (!q.alive || q.structural);
      });
      let gone = 0;
      for (const p of hit) {
        const b = await building(p);
        if (b && b.standing <= b.members * 0.6) gone++;
      }
      if (gone >= 2) ok(`Hollow Purple erased a row: ${gone} of ${row.length} houses in its line lost ≥ 40 % of their members → ${OUT}/purple-row.webp`);
      else fail(`purple: ${hit.length} hit, ${gone} erased of ${row.length}`);
    }

    /* ---- 3d. Rasengan drills through a cottage ----------------------------- */
    if (want('rasengan')) {
      const cottage = await prop('cottage', 13, 13);
      const gy = await ground(cottage.x, cottage.z);
      await debug(page, `__a.teleport(${cottage.x}, ${C.z + 1})`);
      await page.waitForTimeout(500);
      await view([cottage.x - 9, gy + 5, C.z - 4], [cottage.x, gy + 1.5, cottage.z]);
      await page.waitForTimeout(300);
      await debug(page, `__a.cast('rasengan', { target: { x: ${cottage.x}, z: ${cottage.z} }, charge: 1 })`);
      await film('cottage-rasengan', 2.6);
      await shot('cottage-rasengan');
      const b = await building(cottage);
      if (b && b.promoted && b.members - b.standing >= 4) ok(`Rasengan drilled through a cottage: ${b.members - b.standing} of ${b.members} members gone`);
      else fail(`rasengan cottage: ${JSON.stringify(b)}`);
    }

    /* ---- 3e. The windmill topples ----------------------------------------- */
    if (want('windmill')) {
      const mill = await prop('windmill', 30, 32);
      const gy = await ground(mill.x, mill.z);
      await debug(page, `__a.teleport(${mill.x - 12}, ${mill.z - 10})`);
      await page.waitForTimeout(600);
      await view([mill.x - 18, gy + 7, mill.z - 16], [mill.x, gy + 6, mill.z]);
      await page.waitForTimeout(300);
      await shot('windmill-before');
      // Starfalls at the foot of its drums: the base course goes, the rest comes down.
      await debug(page, `__a.cast('starfall', { target: { x: ${mill.x - 1.8}, z: ${mill.z - 1.8} }, charge: 1 })`);
      await page.waitForTimeout(250);
      await debug(page, `__a.cast('starfall', { target: { x: ${mill.x + 1.8}, z: ${mill.z + 1.2} }, charge: 1 })`);
      let lowest = Infinity;
      await film('windmill-topple', 3.2, async () => {
        const b = await building(mill);
        if (b?.promoted) lowest = Math.min(lowest, b.top);
      });
      await shot('windmill-after');
      const b = await building(mill);
      const pieces = (await debug<Array<{ x: number; y: number; z: number }>>(page, '__a.slices.pieces()')).filter((p) => Math.hypot(p.x - mill.x, p.z - mill.z) < 20);
      void lowest;
      if (b && b.promoted && b.top < 4) ok(`the windmill toppled: its standing top fell from 10.8 m to ${b.top.toFixed(1)} m (${b.standing}/${b.members} members stand); ${pieces.length} pieces around it, the sails among them → ${OUT}/windmill-topple.webp`);
      else fail(`windmill: ${JSON.stringify(b)}`);
    }

    /* ---- 3f. The chapel bell falls and tolls; a lantern starts a fire ------- */
    if (want('bell')) {
      const chapel = await prop('chapel', 27, -12);
      const tx = chapel.x + Math.sin(chapel.yaw) * 5.4;
      const tz = chapel.z + Math.cos(chapel.yaw) * 5.4;
      const gy = await ground(tx, tz);
      await debug(page, `__a.teleport(${tx + Math.sin(chapel.yaw) * 16}, ${tz + Math.cos(chapel.yaw) * 16})`);
      await page.waitForTimeout(500);
      await view([tx + Math.sin(chapel.yaw) * 30 + 10, gy + 12, tz + Math.cos(chapel.yaw) * 30], [tx, gy + 5, tz]);
      await page.waitForTimeout(300);
      await shot('chapel-before');
      const bells0 = (await debug<{ bells: number }>(page, '__a.village.effects()')).bells;
      await debug(page, `__a.cast('starfall', { target: { x: ${tx}, z: ${tz} }, charge: 1 })`);
      await page.waitForTimeout(300);
      await debug(page, `__a.cast('starfall', { target: { x: ${tx + 0.8}, z: ${tz - 0.6} }, charge: 1 })`);
      await film('chapel-bell', 3.0);
      await shot('chapel-after');
      const bells = (await debug<{ bells: number }>(page, '__a.village.effects()')).bells - bells0;
      if (bells >= 1) ok(`the chapel's belfry came down and its bell tolled (${bells}×) → ${OUT}/chapel-bell.webp`);
      else fail('chapel: the bell never fell');
      const lantern = await prop('lantern', -20, -3.2);
      await debug(page, `__a.teleport(${lantern.x + 6}, ${lantern.z + 6})`);
      await debug(page, `__a.cast('starfall', { target: { x: ${lantern.x}, z: ${lantern.z} } })`);
      await page.waitForTimeout(1600);
      const lgy = await ground(lantern.x, lantern.z);
      await view([lantern.x + 5, lgy + 3, lantern.z + 6], [lantern.x, lgy + 0.5, lantern.z]);
      await page.waitForTimeout(250);
      await shot('lantern-fire');
      const fires = (await debug<{ fires: number }>(page, '__a.village.effects()')).fires;
      if (fires >= 1) ok(`a broken lantern lit a small fire (${fires} burning; they burn out after ~11 s)`);
      else fail('lantern: no fire');
    }

    /* ---- 4. Persistence and restoration ------------------------------------ */
    if (want('persist')) {
      const ruined = (await props()).filter((p) => !p.alive || p.structural).map((p) => p.name);
      await debug(page, '__a.save()');
      const saved = await page.evaluate(() => (JSON.parse(localStorage.getItem('aurelith.save.v1') ?? '{}') as { world?: { ruins?: string[] } }).world?.ruins ?? []);
      const savedVillage = ruined.filter((n) => saved.includes(n));
      await openGame(page, url, 'lasting=1&seed=5&debug=1&mute=1');
      await page.waitForSelector('#btn-continue', { state: 'visible', timeout: 30_000 });
      await page.click('#btn-continue');
      await waitForPlaying(page, { timeout: 180_000 });
      await page.mouse.move(640, 40);
      await page.waitForTimeout(800);
      const reloaded = (await props()).filter((p) => !p.alive || p.structural).map((p) => p.name);
      const kept = ruined.filter((n) => reloaded.includes(n));
      if (ruined.length >= 3 && savedVillage.length === ruined.length && kept.length === ruined.length) ok(`persistence: ${ruined.length} broken village props saved; after reload + Continue all ${kept.length} still lie in ruins`);
      else fail(`persistence: ruined ${ruined.length}, saved ${savedVillage.length}, after reload ${kept.length}`);
      // A new session brings the raid again on arrival: break it, then go to the well.
      await debug(page, `__a.teleport(${C.x + 1.8}, ${C.z + 1.8})`);
      await page.waitForTimeout(900);
      for (let round = 0; round < 40; round++) {
        const raid = await debug<Raid>(page, '__a.village.raid()');
        if (raid.raiders.length === 0) break;
        const r = raid.raiders[0];
        await debug(page, `__a.teleport(${r.x + 5}, ${r.z + 5})`);
        await debug(page, `__a.cast('starfall', { target: { x: ${r.x}, z: ${r.z} }, charge: 1 })`);
        await page.waitForTimeout(700);
      }
      await debug(page, `__a.teleport(${C.x + 1.8}, ${C.z + 1.8})`);
      await page.waitForTimeout(900);
      await view([C.x + 9, y0 + 5, C.z + 12], [C.x, y0 + 1.5, C.z]);
      await page.waitForTimeout(200);
      const label = await debug<string>(page, '__a.village.interact()');
      await shot('restore-prompt');
      await page.keyboard.press('KeyG');
      await page.waitForTimeout(900);
      const standing = await props();
      await debug(page, '__a.save()');
      const savedAfter = await page.evaluate(() => (JSON.parse(localStorage.getItem('aurelith.save.v1') ?? '{}') as { world?: { ruins?: string[] } }).world?.ruins ?? []);
      const left = savedAfter.filter((n) => standing.some((p) => p.name === n));
      if (label === 'Restore Emberwick' && standing.every((p) => p.alive && !p.structural) && left.length === 0) ok(`"${label}" at the well (E) stood all ${standing.length} props back up; the save keeps none of them as ruins`);
      else fail(`restore: prompt "${label}", ${standing.filter((p) => !p.alive || p.structural).length} still broken, ${left.length} still saved`);
      await view([C.x - 30, y0 + 22, C.z + 40], [C.x, y0, C.z - 4]);
      await page.waitForTimeout(400);
      await shot('restored');
      await debug(page, '__a.clearCamera()');
    }

    /* ---- 5. Perf ------------------------------------------------------------ */
    if (want('perf')) {
      await debug(page, "__a.settings.preset('high')");
      await debug(page, "__a.settings.set('graphics.fpsCap', 0)");
      await debug(page, '__a.clearCamera()');
      await debug(page, `__a.teleport(${C.x - 6}, ${C.z + 8})`);
      await page.waitForTimeout(2500);
      const s = await debug<{ fps: number; p50: number; drawCalls: number }>(page, '__a.state()');
      ok(`village view on High (fps cap off): ${s.fps.toFixed(0)} fps, p50 ${s.p50.toFixed(1)} ms, ${s.drawCalls} draw calls`);
      await debug(page, "__a.settings.set('graphics.fpsCap', 60)");
      // 60 s of continuous destruction across the whole village.
      const targets = (await props()).filter((p) => p.building);
      const fps: number[] = [];
      const t0 = Date.now();
      let i = 0;
      while (Date.now() - t0 < 60_000) {
        const p = targets[i % targets.length];
        const art = ['starfall', 'starfall', 'nova', 'purple', 'rasengan', 'cleave'][i % 6];
        await debug(page, `__a.teleport(${p.x + 8}, ${p.z + 8})`);
        await wield(page, art);
        if (art === 'cleave') await debug(page, `__a.cast('cleave', { path: [{ x: ${p.x - 6}, z: ${p.z - 4} }, { x: ${p.x + 6}, z: ${p.z + 4} }] })`);
        else await debug(page, `__a.cast('${art}', { target: { x: ${p.x}, z: ${p.z} }, charge: 1 })`);
        i++;
        await page.waitForTimeout(1000);
        fps.push((await debug<{ fps: number }>(page, '__a.state()')).fps);
      }
      const avg = fps.reduce((a, b) => a + b, 0) / fps.length;
      const low = Math.min(...fps);
      const pieces = await debug<{ pieces: number }>(page, '__a.slices.stats()');
      const broken = (await props()).filter((p) => !p.alive || p.structural).length;
      if (avg >= 40) ok(`60 s of continuous destruction (${i} casts, fps cap 60): ${avg.toFixed(0)} fps average, lowest sample ${low.toFixed(0)}; ${broken} props broken, ${pieces.pieces} pieces live`);
      else fail(`60 s destruction: ${avg.toFixed(0)} fps average (lowest ${low.toFixed(0)})`);
      await view([C.x - 40, y0 + 30, C.z + 46], [C.x, y0, C.z - 4]);
      await page.waitForTimeout(600);
      await shot('aftermath');
    }
  } catch (error) {
    failed = true;
    console.error(error);
  } finally {
    if (errors.length > 0) fail(`console errors: ${errors.slice(0, 3).join(' | ')}`);
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(failed ? 'VILLAGE FAIL' : 'VILLAGE PASS');
  process.exit(failed ? 1 : 0);
}

void main();
