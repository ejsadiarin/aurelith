/**
 * Blade skills check (#83), production preview, GPU, Training Grounds, real keys and clicks, fixed steps:
 *  - keys: on fresh katana and longsword bars Q… cast each skill (aimed ones from a click at the preview)
 *  - flashcut: nothing moves for the 0.25 s tell, then 12 m; both dummies on the line are cut on arrival, one beside
 *    it is not; a miss leaves the hero open for 0.4 s (no evade), a hit does not; a wall stops it
 *  - stillwater: a Striker's blow and an archer's bolt inside the window do no damage and are answered (stagger);
 *    after the window they hurt; nothing taken, nothing answered
 *  - petal: lands behind the target, on the marked spot, and cuts it
 *  - reed: a held key cuts until 1.6 s at walking pace, a tap a few times; the last cut pushes; an evade leaves it
 *  - shieldrush: 7 m; stops a bolt and breaks a Bulwark's guard with a shield, neither without; carries a Striker into
 *    a Bastion wall for a longer stagger; stops at a heavy one
 *  - oath: what is taken inside the window costs nothing and makes the strike heavier, up to the cap; later it hurts
 *  - sunder: cuts along 11 m, throws them up, breaks a raised wall's block, leaves the hero's footing
 *  - rally: light hits do not break a tell; blows add shield up to the cap; without it a hit interrupts
 *  - spear (#83, #101): Undertow drags the first one in and soaks it, not a Colossus, and stops at a wall; Icicle freezes what is soaked and
 *    leaves a spike that fire melts; Skybolt empties the hands, strikes after its wait, wider on wet ground, and comes back; Heron Vault
 *    lands a spear's length behind; the point does more than the shaft
 *  - twin (#83, #101): blows build tempo and a swing at nothing drops it; Crescendo is as long as the tempo it spends and breaks on a miss;
 *    Windshear cuts twice, takes fire along and stops at stone; Emberbrand lights what a plain blow hits until water puts it out;
 *    Thunderstep goes 8 m, 14 m from wet ground, and stone grounds it
 *  - axe (#83, #101): Sunfall lands in fire where it was aimed, in steam over water, and spares who left the mark; Eclipse Edge swallows an
 *    arrow and is heavier for it, wipes the ground, stops no blade; High Noon climbs, steadies, burns and burns out
 *  - air (#216): Skyward with the real key goes 4.4 m up, straight or ten degrees along WASD, and hangs; two strikes come down from there,
 *    a third is refused until the feet are down; Thunderstep from the air lands beside its target and stuns; Skyclap needs no leap
 *  - winter (#101): Winter's Edge freezes the soaked and the pool, only chills the dry, and reaches 5 m
 *  - lock: in the sandbox and the Training Grounds only the skill's own weapon slots and casts it
 *  - flat: 100 casts leave GPU resources flat and link no shader program (nor does the first of each, in `keys`)
 *  Shots → docs/shots/83/
 *
 *   npm run blades:check   (BLADES_ONLY=keys,flashcut,…; BLADES_SHOTS=0; SMOKE_URL to test a deploy)
 */
import { KEY } from './lib/keys';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { BLADES } from '../src/combat/blades';
import { FAMILIES } from '../src/combat/families';
import { ART_REQUIREMENT, WEAPON_FAMILIES } from '../src/game/builds';
import { SLOT_CATEGORY } from '../src/game/loadout';
import type { SpellId } from '../src/game/types';
import { closeBrowser, captureErrors, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

interface V { x: number; y: number; z: number }
interface Last { id: string; hits: number; power: number; blowAt: number; missed: boolean; slammed: boolean; taken: number; shield: boolean; travelled: number; interrupted: boolean }
interface Blades { running: { id: string; phase: string; t: number } | null; last: Last | null; rally: number; shield: number; reedCuts: number; carrying: number | null; open: boolean; splitting: boolean }
interface State { player: { pos: V; hp: number; maxHp: number }; enemies: Array<{ id: number; kind: string; pos: V; hp: number; air: number; stagger: number }>; cooldowns: Record<string, number> }
interface Foe { broken: number; stagger: number; poise: number; guardBroken: number; airHeight: number }
interface Gpu { geometries: number; textures: number; programs: number; materials: number; objects: number }

const OUT = 'docs/shots/83';
const SHOTS = process.env.BLADES_SHOTS !== '0';
const ONLY = process.env.BLADES_ONLY?.split(',');
const want = (name: string): boolean => !ONLY || ONLY.includes(name);
const KATANA = ['flashcut', 'stillwater', 'petal', 'reed'];
const LONGSWORD = ['shieldrush', 'oath', 'sunder', 'rally'];
/** #83, #101: the other blades' skills, by the weapon they are checked with. */
const OTHERS: Record<string, SpellId[]> = { spear: ['undertow', 'icicle', 'skybolt', 'heron'], twinblades: ['windshear', 'emberbrand', 'thunderstep', 'crescendo'], greataxe: ['sunfall', 'noon'], katana: ['eclipsecut', 'winteredge'] };
const handsOf = (id: SpellId): readonly string[] => {
  const need = ART_REQUIREMENT[id];
  return need.kind === 'blade' ? (need.families ?? WEAPON_FAMILIES) : [];
};
/** #97: the guard skills and who may slot them (lock only). */
const GUARD_HANDS: Record<string, string[]> = { parry: ['katana', 'longsword', 'twinblades', 'greataxe', 'spear', 'bow'], mirror: ['staff', 'wand', 'runehands'], tower: ['longsword'] };
let failed = false;
const check = (pass: boolean, m: string, detail = ''): void => {
  if (!pass) failed = true;
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${m}${detail ? ` (${detail})` : ''}`);
};

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.BLADES_PORT ?? 4187));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  const run = <T = unknown>(js: string): Promise<T> => debug<T>(page, js);
  const step = (n: number, render = false): Promise<unknown> => run(`__a.step(${n}${render ? '' : ', { render: false }'}).then(() => 0)`);
  const blades = (): Promise<Blades> => run<Blades>('__a.blades.state()');
  const state = (): Promise<State> => run<State>('__a.state()');
  const hero = async (): Promise<V> => (await state()).player.pos;
  const foe = (id: number): Promise<Foe> => run<Foe>(`__a.verbs.enemy(${id})`);
  const damage = async (): Promise<number> => (await run<{ total: number }>('__a.training.stats()')).total;
  const spawn = async (type: string, x: number, z: number): Promise<number> => (await run<number[]>(`__a.training.spawn('${type}', ${x}, ${z})`))[0];
  const shot = async (name: string): Promise<void> => {
    if (!SHOTS) return;
    await step(1, true);
    await sharp(await page.screenshot({ type: 'png' })).resize(1024).jpeg({ quality: 74, mozjpeg: true }).toFile(`${OUT}/${name}.jpg`);
  };
  const cursor = async (x: number, z: number): Promise<void> => {
    // The camera has to have settled for the real mouse to mean that point.
    const at = await run<{ clientX: number; clientY: number } | null>(`__a.aim.cursor(${x}, ${z})`);
    if (at) await page.mouse.move(at.clientX, at.clientY);
    await step(2);
  };
  const click = async (): Promise<void> => {
    await page.mouse.down();
    await page.mouse.up();
  };
  /** Hero at (0, 30) facing −z with this weapon, nothing else about. */
  const reset = async (weapon: string, o: { god?: boolean; frozen?: boolean } = {}): Promise<void> => {
    await run(`(async () => {
      __a.training.clear(); __a.training.reset(); __a.elements.clear(); __a.vfx.clear();
      for (const e of __a.hollow.list()) __a.hollow.hit(e.id, 1e9, 1.2);
      __a.builds.wield('${weapon}');
      __a.training.toggle('godMode', ${o.god ?? true});
      __a.training.toggle('freezeDummies', ${o.frozen ?? true});
      __a.teleport(0, 30); __a.arts.face(Math.PI); __a.clearCamera();
      await __a.step(130, { render: false });
      __a.teleport(0, 30); __a.arts.face(Math.PI);
      await __a.step(4);
      __a.training.resetStats();
    })()`);
  };
  /** The skill from the harness at a point. */
  const cast = (id: string, x = 0, z = 18, charge = 1): Promise<boolean> => run<boolean>(`__a.cast('${id}', { target: { x: ${x}, z: ${z} }, charge: ${charge} })`);
  const until = async (done: (b: Blades) => boolean, most = 200, every = 1): Promise<number> => {
    for (let i = 0; i < most; i += every) {
      if (done(await blades())) return i;
      await step(every);
    }
    return most;
  };

  try {
    await page.addInitScript(`{
      window.__links = 0;
      const link = WebGL2RenderingContext.prototype.linkProgram;
      WebGL2RenderingContext.prototype.linkProgram = function (p) { window.__links++; return link.call(this, p); };
    }`);
    await openGame(page, url, 'play=1&training=1&seed=83&debug=1&mute=1&weapon=katana');
    await waitForPlaying(page, { timeout: 180_000 });
    await debug(page, '__a.builds.plain(true)');
    await run(`(async () => { __a.settings.set('graphics.fpsCap', 0); __a.training.toggle('noCooldowns', true); __a.training.toggle('infiniteFocus', true); __a.training.panel(false); __a.pause(); await __a.step(60); })()`);
    const links0 = await run<number>('window.__links');

    if (want('keys')) {
      for (const [weapon, keys] of [
        ['katana', [['q', 'flashcut', true], ['z', 'petal', true], ['e', 'stillwater', false], ['f', 'reed', false]]],
        ['longsword', [['q', 'shieldrush', true], ['e', 'oath', false], ['r', 'sunder', true], ['1', 'rally', false]]],
      ] as const) {
        await reset(weapon);
        await run('__a.loadout.reset()');
        // Off the default bar since #111; still in the pool.
        if (weapon === 'katana') await run("(__a.loadout.set(1, 'stillwater'), __a.loadout.set(3, 'reed'), __a.loadout.set(4, 'petal'))");
        const cast: string[] = [];
        const previewed: string[] = [];
        for (const [key, id, aimed] of keys) {
          await run('(__a.teleport(0, 30), __a.arts.face(Math.PI))');
          await step(30, true);
          await cursor(0, 24);
          await page.keyboard.press(key);
          await step(2, true);
          if (aimed) {
            const aim = await run<{ aiming: string | null; visible: boolean }>('__a.aim.state()');
            if (aim.aiming === id && aim.visible) previewed.push(id);
            if (id !== 'petal') await shot(`aim-${id}`);
            await click();
          }
          await step(2);
          if ((await blades()).last?.id === id) cast.push(id);
          await until((b) => b.running === null);
          await step(70);
        }
        const all = keys.map((k) => k[1]);
        check(cast.join() === all.join(), `${weapon}: the real keys ${keys.map((k) => k[0].toUpperCase()).join(' ')} cast ${all.join(', ')}`, cast.join());
        check(previewed.length === keys.filter((k) => k[2]).length, `${weapon}: the aimed ones show their reach first`, previewed.join());
      }
      const late = (await run<number>('window.__links')) - links0;
      check(late === 0, 'the first cast of each links no shader program', `${late} linked`);
    }

    if (want('flashcut')) {
      await reset('katana');
      const near = await spawn('sentinel', 0, 25);
      const far = await spawn('sentinel', 0.5, 20.5);
      const aside = await spawn('sentinel', 3.4, 23);
      await cast('flashcut');
      await step(14);
      const tell = await hero();
      await shot('flashcut-tell');
      check(Math.hypot(tell.x, tell.z - 30) < 0.15, 'Flashcut: the hero does not move during its 0.25 s tell', `${Math.hypot(tell.x, tell.z - 30).toFixed(2)} m at 0.23 s`);
      check((await damage()) === 0, 'nothing is cut before the dash');
      await step(9);
      const gone = await hero();
      check(30 - gone.z > 10.5 && 30 - gone.z < 12.6, 'then 12 m in 0.12 s', `${(30 - gone.z).toFixed(1)} m`);
      const before = await damage();
      await step(8);
      const b = await blades();
      check(before === 0 && b.last?.hits === 2, 'the two it passed are cut only on arrival', `${b.last?.hits} hit at ${b.last?.blowAt.toFixed(2)} s`);
      check((await foe(aside)).poise >= 30 && (await foe(near)).poise < 30 && (await foe(far)).poise < 30, 'the one beside the line is untouched');
      await shot('flashcut-open');
      // A hit lets the hero move on at once; a miss does not.
      await step(6);
      check(await run<boolean>('__a.verbs.dodge(1, 0)'), 'after a hit the hero can evade');
      await reset('katana');
      await cast('flashcut');
      await until((x) => x.last?.missed === true);
      const open: number[] = [];
      let free = -1;
      for (let i = 0; i < 40 && free < 0; i++) {
        if ((await blades()).open) open.push(i);
        if (await run<boolean>('__a.verbs.dodge(1, 0)')) free = i;
        await step(1);
      }
      await shot('flashcut-miss');
      check(free >= 22 && free <= 26, 'a miss stands open for 0.4 s: no evade until then', `free after ${(free / 60).toFixed(2)} s`);
      // Raised stone stops it.
      await reset('katana');
      await run('__a.elements.cover(0, 24, 0, 1)');
      await step(40);
      await cast('flashcut');
      await until((x) => x.running === null);
      const stopped = await hero();
      check(stopped.z > 24, 'a raised wall stops the dash', `${(30 - stopped.z).toFixed(1)} m`);
    }

    if (want('stillwater')) {
      const striker = async (wait: number): Promise<{ hp: number; maxHp: number; b: Blades; id: number; foe: Foe; total: number }> => {
        await reset('katana', { god: false, frozen: false });
        const id = await spawn('striker', 0, 26.4);
        await run(`__a.training.toggle('godMode', false)`);
        // Into its windup, then raise the stance `wait` s before the blow.
        for (let i = 0; i < 400 && (await foe2(id)).windup <= 0; i++) await step(1);
        while ((await foe2(id)).windup > wait) await step(1);
        const hp0 = (await state()).player.hp;
        await cast('stillwater', 0, 26);
        await step(Math.round(wait * 60) + 3);
        const s = await state();
        const b = await blades();
        await step(6);
        return { hp: hp0 - s.player.hp, maxHp: s.player.maxHp, b, id, foe: await foe(id), total: await damage() };
      };
      const foe2 = (id: number): Promise<{ windup: number }> => run(`__a.verbs.enemy(${id})`);
      const hit = await striker(0.4);
      await shot('stillwater');
      check(hit.hp <= 0.5 && hit.b.last?.taken === 1 && hit.foe.broken > 1 && hit.total > 0, "Stillwater: a Striker's blow in the window does nothing and is answered", `lost ${hit.hp.toFixed(1)} hp, broken ${hit.foe.broken.toFixed(1)} s, ${Math.round(hit.total)} damage`);
      const late = await striker(0.8);
      check(late.hp > 1 && late.b.last?.taken === 0 && late.total === 0, 'the same blow 0.2 s after the window hurts and gets no answer', `lost ${late.hp.toFixed(1)} hp`);
      await reset('katana');
      await cast('stillwater');
      await step(37);
      const idle = await blades();
      check(idle.running === null && idle.last?.hits === 0 && idle.last.power === 0, 'nothing taken: it just ends');
      // An archer's bolt.
      await reset('katana', { god: false });
      const archer = await run<number>(`__a.spawnEnemy('archer', 0, 22.5)`);
      await step(20);
      await run(`__a.hollow.force(${archer}, 'windup')`);
      const flying = async (): Promise<boolean> => (await run<{ shots: Array<{ team: string }> }>('__a.elements.state()')).shots.some((x) => x.team === 'hollow');
      for (let i = 0; i < 120 && !(await flying()); i++) await step(1);
      const hp0 = (await state()).player.hp;
      await cast('stillwater', 0, 22);
      await until((x) => (x.last?.taken ?? 0) > 0, 36);
      await step(6);
      const bolt = await blades();
      check(bolt.last?.taken === 1 && bolt.last.hits >= 1 && hp0 - (await state()).player.hp <= 0.5, "an archer's bolt is cut down and the cut reaches the archer", `${bolt.last?.taken} taken, ${bolt.last?.hits} hit`);
    }

    if (want('petal')) {
      await reset('katana');
      const id = await spawn('sentinel', 0, 24);
      await cast('petal', 0.6, 24);
      await step(24);
      const up = await hero();
      await shot('petal-air');
      await until((b) => b.running === null);
      const down = await hero();
      const b = await blades();
      check(up.y > down.y + 1.6, 'Falling Petal leaps over the target', `${(up.y - down.y).toFixed(1)} m up`);
      check(down.z < 22.8 && down.z > 21 && Math.abs(down.x) < 0.5, 'and lands behind it', `${(24 - down.z).toFixed(1)} m past`);
      check(b.last?.hits === 1 && (await foe(id)).poise < 30, 'the draw as it lands cuts the target');
      await shot('petal-land');
    }

    if (want('reed')) {
      await reset('katana');
      await run("(__a.loadout.reset(), __a.loadout.set(3, 'reed'))");
      await spawn('sentinel', 0, 27.2);
      await cursor(0, 26);
      const z0 = (await hero()).z;
      await page.keyboard.down('w');
      await page.keyboard.down(KEY.skill4);
      await step(60);
      const mid = await blades();
      const walked = z0 - (await hero()).z;
      await shot('reed');
      check(mid.running?.id === 'reed' && mid.reedCuts >= 7, 'Reed Storm keeps cutting while its key is down', `${mid.reedCuts} cuts in 1 s`);
      await page.keyboard.up('w');
      const n = await until((b) => b.running?.phase === 'end', 90);
      check(n + 60 >= 93 && n + 60 <= 100, 'it ends by itself at 1.6 s', `${((n + 60) / 60).toFixed(2)} s`);
      await page.keyboard.up(KEY.skill4);
      check(walked > 0.6 && walked < 2.4, 'the hero walks slowly meanwhile', `${walked.toFixed(1)} m in 1 s`);
      await reset('katana');
      const runner = await spawn('striker', 0, 27.4);
      const at0 = (await state()).enemies.find((e) => e.id === runner)!.pos.z;
      await cursor(0, 26);
      await page.keyboard.press(KEY.skill4);
      await until((b) => b.running === null);
      const tap = await blades();
      await step(40);
      const pushed = at0 - (await state()).enemies.find((e) => e.id === runner)!.pos.z;
      check(tap.reedCuts === BLADES.reed.least, 'a tap gives a few cuts', String(tap.reedCuts));
      check(pushed > 1, 'the last cut pushes', `${pushed.toFixed(1)} m`);
      await page.keyboard.down(KEY.skill4);
      await step(30);
      const left = await run<boolean>('__a.verbs.dodge(1, 0)');
      check(left && (await blades()).running === null, 'an evade leaves it at any time');
      await page.keyboard.up(KEY.skill4);
    }

    const bolts = async (shield: boolean): Promise<{ lost: number; last: Last | null }> => {
      await reset('longsword', { god: false });
      if (!shield) await run(`__a.builds.unequip('offhand')`);
      const archer = await run<number>(`__a.spawnEnemy('archer', 0, 14)`);
      await step(20);
      await run(`__a.hollow.force(${archer}, 'windup')`);
      const near = async (): Promise<boolean> => (await run<{ shots: Array<{ team: string; z: number }> }>('__a.elements.state()')).shots.some((s) => s.team === 'hollow' && s.z > 17);
      for (let i = 0; i < 140 && !(await near()); i++) await step(1);
      const hp0 = (await state()).player.hp;
      await cast('shieldrush', 0, 14);
      let low = hp0;
      for (let i = 0; i < 50; i++) {
        await step(1);
        low = Math.min(low, (await state()).player.hp);
      }
      return { lost: hp0 - low, last: (await blades()).last };
    };

    if (want('shieldrush')) {
      await reset('longsword');
      await cast('shieldrush');
      await until((b) => b.running === null);
      const ran = 30 - (await hero()).z;
      check(ran > 6.4 && ran < 7.3, 'Shield Rush charges 7 m', `${ran.toFixed(1)} m`);
      const covered = await bolts(true);
      check(covered.lost <= 0.5 && (covered.last?.taken ?? 0) >= 1, "it stops an archer's bolt", `lost ${covered.lost.toFixed(1)} hp, ${covered.last?.taken} stopped`);
      const bare = await bolts(false);
      check(bare.lost > 0.5 && bare.last?.taken === 0, 'without a shield the bolt goes through', `lost ${bare.lost.toFixed(1)} hp`);
      for (const shield of [true, false]) {
        await reset('longsword');
        if (!shield) await run(`__a.builds.unequip('offhand')`);
        const id = await spawn('bulwark', 0, 26);
        await cast('shieldrush');
        await until((b) => (b.last?.hits ?? 0) > 0);
        const broken = (await foe(id)).guardBroken > 0;
        check(broken === shield, shield ? "it breaks a Bulwark's guard" : 'a shoulder charge does not');
      }
      await reset('longsword');
      const open = await spawn('striker', 0, 26);
      const z0 = (await state()).enemies.find((e) => e.id === open)!.pos.z;
      await cast('shieldrush');
      const carried = await until((b) => b.carrying === open, 40);
      await until((b) => b.running === null);
      const freeStagger = (await foe(open)).stagger;
      const free = (await blades()).last;
      await step(20);
      const moved = z0 - (await state()).enemies.find((e) => e.id === open)!.pos.z;
      check(carried < 40 && moved > 2.5 && !free?.slammed, 'the first target is carried along', `${moved.toFixed(1)} m`);
      await reset('longsword');
      const pinned = await spawn('striker', 0, 27);
      await run('__a.elements.cover(0, 23.8, 0, 1)');
      await step(40);
      await cast('shieldrush');
      await until((b) => b.running === null);
      const slam = (await blades()).last;
      const slamStagger = (await foe(pinned)).stagger;
      await shot('shieldrush-slam');
      check(Boolean(slam?.slammed) && slamStagger > freeStagger + 0.8, 'and rammed into a Bastion wall it staggers longer', `${slamStagger.toFixed(1)} s against ${freeStagger.toFixed(1)} s`);
      await reset('longsword');
      const heavy = await spawn('colossus', 0, 24.5);
      await cast('shieldrush');
      await until((b) => b.running === null);
      const held = (await state()).enemies.find((e) => e.id === heavy)!.pos.z;
      check(Math.abs(held - 24.5) < 0.2 && (await blades()).last?.hits === 1, 'a Colossus is struck but not moved');
    }

    if (want('oath')) {
      const oath = async (amount: number, at: number): Promise<{ lost: number; last: Last; total: number }> => {
        await reset('longsword', { god: false });
        const id = await spawn('sentinel', 0, 27.4);
        const max = (await state()).player.maxHp;
        const hp0 = (await state()).player.hp;
        await cast('oath', 0, 26);
        await step(Math.round(at * 60));
        if (amount > 0) await run(`__a.blades.strikeHero(${max * amount}, 0, 27.4, ${id})`);
        const lost = hp0 - (await state()).player.hp;
        await step(1);
        if (amount > 0.1 && at < 0.5) await shot('oath-held');
        await until((b) => b.running === null);
        const b = await blades();
        await step(2);
        return { lost, last: b.last!, total: await damage() };
      };
      const empty = await oath(0, 0.3);
      const small = await oath(0.08, 0.3);
      const big = await oath(0.24, 0.3);
      await shot('oath-strike');
      const huge = await oath(3, 0.3);
      check(small.lost <= 0.5 && big.lost <= 0.5 && huge.lost <= 0.5, "Oath's Answer: blows inside its 0.8 s cost nothing");
      check(empty.last.power < small.last.power && small.last.power < big.last.power, 'the more held, the heavier the strike', `${empty.last.power.toFixed(1)} < ${small.last.power.toFixed(1)} < ${big.last.power.toFixed(1)} × spell power`);
      check(huge.last.power === BLADES.oath.most && empty.total > 0, 'up to a cap', `${huge.last.power} × spell power`);
      const late = await oath(0.08, 0.92);
      check(late.lost > 0.5 && late.last.taken === 0, 'after it, a blow lands', `lost ${late.lost.toFixed(1)} hp`);
      await reset('longsword');
      await run('__a.loadout.reset()');
      await cursor(0, 24);
      await page.keyboard.press('e');
      await step(12);
      await page.keyboard.press('e');
      const n = await until((b) => b.running === null);
      check(n < 20, 'pressing it again answers early', `${((n + 12) / 60).toFixed(2)} s`);
    }

    if (want('sunder')) {
      await reset('longsword');
      const line = [await spawn('striker', 0, 27), await spawn('striker', 0.4, 22), await spawn('striker', 0, 15.8)];
      const beyond = await spawn('striker', 0, 11);
      const ground = (z: number): Promise<number> => run<number>(`__a.terrain.heightAt(0, ${z})`);
      const g0 = [await ground(30), await ground(24)];
      await cast('sunder');
      await step(Math.round(BLADES.sunder.windup * 60) - 3);
      const early = await damage();
      await shot('sunder-up');
      await step(6);
      const most = new Map<number, number>();
      for (let i = 0; i < 40; i++) {
        await step(1);
        for (const e of (await state()).enemies) most.set(e.id, Math.max(most.get(e.id) ?? 0, e.air));
        if (i === 12) await shot('sunder');
      }
      const b = await blades();
      const p = await hero();
      check(early === 0, `Sunder: nothing lands during its ${BLADES.sunder.windup} s windup`);
      check(b.last?.hits === 3 && line.every((id) => (most.get(id) ?? 0) > 0.2) && (most.get(beyond) ?? 0) < 0.1, 'everything on its 15 m is struck and thrown up, nothing past it', `${b.last?.hits} hit`);
      check(g0[1] - (await ground(24)) > 0.25 && Math.abs(g0[0] - (await ground(30))) < 0.06 && Math.abs(p.z - 30) < 0.3, "the ground splits ahead, not under the hero's feet", `${(g0[1] - (await ground(24))).toFixed(2)} m ahead, ${(g0[0] - (await ground(30))).toFixed(2)} m under the feet`);
      await reset('longsword');
      const behind = await spawn('striker', 0, 20.5);
      await run('__a.elements.cover(0, 24, 0, 1)');
      await step(40);
      const walls = (): Promise<Array<{ standing: number }>> => run('__a.elements.cover()');
      const w0 = (await walls())[0]?.standing ?? 0;
      await cast('sunder');
      await step(70);
      const w1 = (await walls())[0]?.standing ?? 0;
      check(w0 === 9 && w1 < w0, 'it breaks the block of a raised wall it meets', `${w0} → ${w1} blocks, ${(await foe(behind)).poise < 24 ? 'reaches' : 'spares'} what stood behind`);
    }

    if (want('stone')) {
      // #101: Faultline's ridge, Stonebreaker on a wall, on a ridge, on nothing.
      interface Stone { last: { id: string; hits: number; power: number; edge: string | null; blocks: number } | null }
      const stone = (): Promise<Stone> => run<Stone>('__a.stone.state()');
      const standing = async (): Promise<number> => (await run<Array<{ standing: number }>>('__a.elements.cover()')).reduce((n, w) => n + w.standing, 0);
      await reset('greataxe');
      const line = [await spawn('striker', 0, 26), await spawn('striker', 0.4, 22.5)];
      const past = await spawn('striker', 0, 16);
      const aside = await spawn('striker', 4, 24);
      const g0 = await run<number>('__a.terrain.heightAt(0, 24)');
      await cast('faultline');
      await step(30);
      const early = await damage();
      await step(40);
      const f = (await stone()).last;
      check(early === 0 && f?.id === 'faultline' && f.hits === 2 && f.blocks >= 6, `Faultline: nothing lands in its windup, then both on its 10 m are struck and ${f?.blocks} blocks stand`, JSON.stringify(f));
      check((await damage()) > 0 && [past, aside].length === 2 && Math.abs((await run<number>('__a.terrain.heightAt(0, 24)')) - g0) < 0.05, 'the ground under the ridge is raised, not dug');
      const sides = await state().then((s) => s.enemies.filter((e) => line.includes(e.id)).map((e) => Math.abs(e.pos.x)));
      check(sides.length === 2 && sides.every((x) => x > 0.7), 'they are thrown off to the sides of it', sides.map((x) => x.toFixed(1)).join(', '));
      await shot('faultline');
      await step(60 * 9, false);
      check((await standing()) === 0, 'the ridge is gone after 8 s');

      await reset('longsword');
      const ahead = [await spawn('striker', 0, 21), await spawn('striker', 1, 18.5)];
      await cast('stonebreaker');
      await step(80);
      const air = (await stone()).last;
      check(air?.blocks === 0 && air.hits === 0, 'Stonebreaker with no stone in reach is a short blow and nothing more', JSON.stringify(air));
      await run('__a.elements.cover(0, 27.2, 0, 1)');
      await step(50);
      const w0 = await standing();
      await cast('stonebreaker');
      await step(80);
      const b = (await stone()).last;
      check(Boolean(b && b.blocks >= 2 && b.hits === ahead.length), `a wall in reach bursts (${b?.blocks} of ${w0} blocks) and its pieces strike both behind it`, JSON.stringify(b));
      await shot('stonebreaker');
    }

    if (want('rally')) {
      const shaken = async (rally: boolean): Promise<Blades> => {
        await reset('longsword', { god: false });
        if (rally) {
          await cast('rally');
          await step(70);
        }
        await cast('sunder');
        await step(12);
        await run('__a.blades.strikeHero(12, 0, 26)');
        await step(2);
        return blades();
      };
      const bare = await shaken(false);
      check(Boolean(bare.last?.interrupted) && bare.running === null, 'a light hit in a tell interrupts it');
      const steady = await shaken(true);
      check(steady.rally > 5 && !steady.last?.interrupted && steady.running?.id === 'sunder', 'under Rallying Light it does not', `${steady.rally.toFixed(1)} s left`);
      await reset('longsword');
      await spawn('sentinel', 0, 27.4);
      await cast('rally');
      await step(22);
      await shot('rally');
      await step(30);
      const max = (await state()).player.maxHp;
      const gains: number[] = [];
      for (let i = 0; i < 9; i++) {
        await run("__a.cast('bolt')");
        await step(24);
        gains.push((await blades()).shield / max);
      }
      check(gains[0] > 0.015 && gains[0] < 0.03 && gains[8] <= BLADES.rally.cap + 1e-6 && gains[8] > 0.1, 'each blow landed adds a little shield, up to its cap', `${gains.map((g) => (g * 100).toFixed(0)).join(' ')} % of health`);
      await step(500);
      check((await blades()).rally === 0, 'and it runs out');
    }

    /** Statuses and place of one dummy. */
    const foeState = async (id: number): Promise<{ x: number; z: number; statuses: Record<string, number> }> => {
      const pos = (await state()).enemies.find((e) => e.id === id)?.pos ?? { x: NaN, y: 0, z: NaN };
      const el = (await run<{ enemies: Array<{ id: number; statuses: Record<string, number> }> }>('__a.elements.state()')).enemies.find((e) => e.id === id);
      return { x: pos.x, z: pos.z, statuses: el?.statuses ?? {} };
    };
    const ground = (x: number, z: number): Promise<{ here: { burning: number; wet: number; ice: number } }> => run(`__a.elements.surfaces(${x}, ${z})`);

    if (want('spear')) {
      interface Fam { spear: { phase: string; host: number | null } | null; inHand: boolean; spikes: number }
      const fam = (): Promise<Fam> => run<Fam>('__a.families.state()');
      await reset('spear');
      const far = await spawn('striker', 0, 21);
      await cast('undertow');
      await step(15);
      check((await damage()) === 0, 'Undertow: nothing leaves the point during its 0.28 s tell');
      await until((b) => b.running === null);
      const pulled = await foeState(far);
      const b1 = await blades();
      check(30 - pulled.z < 4.2 && 30 - pulled.z > 2.4 && (pulled.statuses.soaked ?? 0) > 0 && b1.last?.hits === 2, 'the one it reaches is soaked and hauled onto the point', `from 9 m to ${(30 - pulled.z).toFixed(1)} m, ${b1.last?.hits} hits`);
      check((await ground(0, 24)).here.wet > 0.3, 'its way is wet');
      await reset('spear');
      const heavy = await spawn('colossus', 0, 23);
      await cast('undertow');
      await until((b) => b.running === null);
      const still = await foeState(heavy);
      check(Math.abs(still.z - 23) < 0.2 && (await blades()).last?.hits === 1, 'a Colossus only gets wet');
      await reset('spear');
      const hidden = await spawn('striker', 0, 21);
      await run('__a.elements.cover(0, 25, 0, 1)');
      await step(40);
      await cast('undertow');
      await until((b) => b.running === null);
      check((await blades()).last?.hits === 0 && Math.abs((await foeState(hidden)).z - 21) < 0.2, 'a raised wall stops it');

      await reset('spear');
      const dry = await spawn('striker', -0.4, 27);
      const wet = await spawn('striker', 0.3, 25.2);
      await run(`__a.elements.status(${wet}, 'soaked')`);
      await cast('icicle');
      await step(Math.round(FAMILIES.icicle.tell * 60) - 2);
      check((await damage()) === 0, `Icicle: nothing during its ${FAMILIES.icicle.tell} s tell`);
      await until((b) => b.running === null);
      await step(30);
      const covers = (): Promise<Array<{ kind: string; standing: number }>> => run('__a.elements.cover()');
      check((await foeState(wet)).statuses.frozen > 0 && !((await foeState(dry)).statuses.frozen > 0), 'it freezes the soaked one, chills the dry one', JSON.stringify([(await foeState(wet)).statuses, (await foeState(dry)).statuses]));
      check((await covers()).some((c) => c.kind === 'ice' && c.standing === 1) && (await fam()).spikes === 1, 'and leaves a spike standing');
      await run(`__a.elements.paint('solar', 0, ${30 - FAMILIES.icicle.at}, 2)`);
      await step(20);
      check((await covers()).length === 0, 'fire melts the spike');

      const bolt = async (soak: boolean): Promise<{ hits: number; aside: boolean; at: number; empty: boolean; back: Fam }> => {
        await reset('spear');
        await spawn('striker', 0, 20);
        const beside = await spawn('striker', 3.9, 20);
        if (soak) await run("__a.elements.paint('tide', 0, 20, 3)");
        await cast('skybolt', 0, 20);
        for (let i = 0; i < 60 && (await fam()).spear?.phase !== 'stuck'; i++) await step(1);
        const n0 = (await blades()).last!.hits;
        await cast('undertow');
        const empty = !(await fam()).inHand && (await blades()).running === null;
        let at = 0;
        while (at < 90 && (await blades()).last!.hits <= n0) { await step(1); at++; }
        const hits = (await blades()).last!.hits;
        const aside = (await foe(beside)).poise < 24;
        await step(60);
        return { hits, aside, at, empty, back: await fam() };
      };
      const dryBolt = await bolt(false);
      check(dryBolt.empty, 'Skybolt: while the spear is away the hands are empty');
      check(Math.abs(dryBolt.at / 60 - FAMILIES.skybolt.wait) < 0.08 && dryBolt.hits === 2 && !dryBolt.aside, `the lightning comes ${FAMILIES.skybolt.wait} s after it sticks, 3 m wide`, `${(dryBolt.at / 60).toFixed(2)} s, ${dryBolt.hits} hits`);
      check(dryBolt.back.inHand && dryBolt.back.spear === null, 'and the spear is back in the hand');
      check((await bolt(true)).aside, 'on wet ground it reaches further');

      await reset('spear');
      const over = await spawn('striker', 0, 25);
      await cast('heron', 0, 25);
      await step(34);
      const up = await hero();
      await until((b) => b.running === null);
      const down = await hero();
      check(up.y - down.y > 2.2 && down.z < 21.8 && down.z > 19.5, "Heron Vault goes over and lands a spear's length behind", `${(up.y - down.y).toFixed(1)} m up, ${(25 - down.z).toFixed(1)} m past`);
      check((await blades()).last?.hits === 1 && (await foe(over)).poise < 24, 'and strikes back');

      // The point against the shaft: the same thrust near and at the end of its reach.
      const poke = async (z: number): Promise<number> => {
        await reset('spear');
        await spawn('sentinel', 0, z);
        await run('__a.verbs.unlock()');
        const got: number[] = [];
        for (let i = 0; i < 12; i++) {
          const before = await damage();
          await run("__a.cast('bolt')");
          await step(45);
          got.push((await damage()) - before);
        }
        return Math.min(...got);
      };
      const near = await poke(27.4);
      const tip = await poke(25);
      check(tip > near * 1.15 && tip < near * 1.4, 'a blow with the point does more than one with the shaft', `${near.toFixed(0)} against ${tip.toFixed(0)}`);
    }

    if (want('twin')) {
      interface Twin { tempo: number; brand: number; shears: Array<{ head: number; edge: string | null }>; cuts: number; spent: number }
      const twin = (): Promise<Twin> => run<Twin>('__a.families.twin()');
      const swing = async (n: number): Promise<void> => {
        for (let i = 0; i < n; i++) {
          await run("__a.cast('bolt')");
          await step(24);
        }
      };
      await reset('twinblades');
      await cast('crescendo', 0, 26);
      await until((b) => b.running === null);
      const miss = await blades();
      check(Boolean(miss.last?.missed) && (await twin()).cuts === 1 && !(await run<boolean>('__a.verbs.dodge(1, 0)')), 'Crescendo at nobody breaks on its first cut and leaves the hero open');
      await reset('twinblades');
      await spawn('sentinel', 0, 27.2);
      await cast('crescendo', 0, 26);
      await until((b) => b.running === null);
      const none = [(await twin()).cuts, (await blades()).last!.power];
      await reset('twinblades');
      await spawn('sentinel', 0, 27.2);
      await swing(11);
      const built = (await twin()).tempo;
      await cast('crescendo', 0, 26);
      await until((b) => b.running === null);
      const full = [(await twin()).cuts, (await blades()).last!.power];
      check(built === 10, 'eleven blows build a full tempo', String(built));
      check(none[0] === 3 && full[0] === 8 && full[1] > none[1] * 1.7 && (await twin()).tempo === 0, 'Crescendo spends it: 3 cuts at none, 8 at full, and a heavier last one', `${none.join(' / ')} against ${full.join(' / ')}`);
      await reset('twinblades');
      await spawn('sentinel', 0, 27.2);
      await swing(4);
      const some = (await twin()).tempo;
      await run('(__a.verbs.unlock(), __a.training.clear())');
      await run("__a.aim.cursor(0, 34)");
      await page.keyboard.press('v');
      await step(40);
      check(some >= 3 && (await twin()).tempo === 0, 'a swing at nothing drops it', `${some} → ${(await twin()).tempo}`);

      await reset('twinblades');
      const line = [await spawn('colossus', 0, 26.4), await spawn('striker', 0.4, 17.4)];
      await run("__a.elements.paint('solar', 0, 21.5, 1.4)");
      await cast('windshear', 0, 14);
      await step(14);
      check((await damage()) === 0, 'Windshear: nothing during its 0.26 s tell');
      await step(50);
      const cut = await blades();
      check(cut.last?.hits === 4, 'it cuts both on its way, twice each', String(cut.last?.hits));
      check(!((await foeState(line[0])).statuses.burning > 0) && (await foeState(line[1])).statuses.burning > 0, 'past the fire it burns, before it it does not', JSON.stringify([await foeState(line[0]), await foeState(line[1])]));
      await reset('twinblades');
      await spawn('striker', 0, 20);
      await run('__a.elements.cover(0, 25, 0, 1)');
      await step(40);
      await cast('windshear', 0, 14);
      await step(60);
      check((await blades()).last?.hits === 0, 'a raised wall stops it');

      await reset('twinblades');
      const lit = await spawn('sentinel', 0, 27.2);
      await cast('emberbrand', 0, 26);
      await step(60);
      await swing(1);
      check((await twin()).brand > 6 && (await foeState(lit)).statuses.burning > 0, 'Emberbrand: one plain blow sets its target alight');
      await run('__a.elements.clear()');
      await run("__a.elements.paint('tide', 0, 30, 2)");
      await step(3);
      const cloud = await run<{ here: { steam: number } }>('__a.elements.surfaces(0, 30)');
      check((await twin()).brand === 0 && cloud.here.steam > 0, 'water puts it out in a cloud');

      const run8 = async (setup: string): Promise<Blades> => {
        await reset('twinblades');
        await run(`(async () => { ${setup}; await __a.step(40); })()`);
        await cast('thunderstep', 0, 14);
        await until((b) => b.running === null);
        return blades();
      };
      const dry = (await run8('0')).last!.travelled;
      const soaked = (await run8("__a.elements.paint('tide', 0, 29, 2.4)")).last!.travelled;
      check(Math.abs(dry - 8) < 0.4 && Math.abs(soaked - 14) < 0.5, 'Thunderstep goes 8 m, 14 m from wet ground', `${dry.toFixed(1)} m, ${soaked.toFixed(1)} m`);
      const stone = await run8('__a.elements.cover(0, 25, 0, 1)');
      check(Boolean(stone.last?.missed) && stone.last!.travelled < 5 && !(await run<boolean>('__a.verbs.dodge(1, 0)')), 'raised stone grounds it and leaves the hero open', `${stone.last!.travelled.toFixed(1)} m`);
      await reset('twinblades');
      const a = await spawn('striker', 0, 26);
      const b2 = await spawn('striker', 3, 25);
      await run(`(__a.elements.status(${a}, 'soaked'), __a.elements.status(${b2}, 'soaked'))`);
      await cast('thunderstep', 0, 14);
      await until((b) => b.running === null);
      await step(20);
      check((await foeState(b2)).statuses.charged > 0, 'it arcs from a soaked one to the next');
    }

    if (want('axe')) {
      interface Edge { noon: { left: number; out: number; power: number; damage: number }; swallowed: number; darks: number }
      const edge = (): Promise<Edge> => run<Edge>('__a.families.edge()');
      await reset('greataxe');
      const under = await spawn('striker', 0, 23);
      const outside = await spawn('striker', 5.8, 23);
      await cast('sunfall', 0, 23);
      await step(50);
      check((await damage()) === 0 && (await hero()).y > 1.5, 'Sunfall: nothing lands while it is in the air');
      await until((b) => b.running === null);
      await step(4);
      const landed = await blades();
      check(landed.last?.hits === 1 && (await foeState(under)).statuses.burning > 0 && (await foe(outside)).poise >= 24, 'it comes down on the mark in fire; one step outside it is spared', `${landed.last?.hits} hit`);
      check((await ground(0, 23)).here.burning > 0.3 && Math.abs((await hero()).z - 24.9) < 0.6, 'the ground there burns');
      await reset('greataxe');
      await run("__a.elements.paint('tide', 0, 23, 4)");
      await cast('sunfall', 0, 23);
      await until((b) => b.running === null);
      await step(3);
      const cloud = await run<{ here: { steam: number; burning: number } }>('__a.elements.surfaces(0, 23)');
      check(cloud.here.steam > 0.3 && cloud.here.burning === 0, 'over water it goes up in steam');

      const cutAt = async (arrow: boolean): Promise<{ lost: number; b: Blades; e: Edge }> => {
        await reset('katana', { god: false });
        if (arrow) {
          const archer = await run<number>(`__a.spawnEnemy('archer', 0, 17)`);
          await step(20);
          await run(`__a.hollow.force(${archer}, 'windup')`);
          const away = async (): Promise<number> => {
            const p = await hero();
            const shot = (await run<{ shots: Array<{ team: string; x: number; z: number }> }>('__a.elements.state()')).shots.find((s) => s.team === 'hollow');
            return shot ? Math.hypot(shot.x - p.x, shot.z - p.z) : Infinity;
          };
          // Timed as a player would: started so that the blade is dark when the arrow gets there.
          let before = Infinity;
          for (let i = 0; i < 260; i++) {
            const now = await away();
            if (Number.isFinite(before) && (now - 2.3) / Math.max(0.01, before - now) <= FAMILIES.eclipsecut.quick * 60) break;
            before = now;
            await step(1);
          }
        } else await run("__a.elements.paint('solar', 0, 24, 2)");
        const hp0 = (await state()).player.hp;
        await cast('eclipsecut', 0, 18);
        await until((x) => x.running === null, 80);
        await step(30);
        return { lost: hp0 - (await state()).player.hp, b: await blades(), e: await edge() };
      };
      const plain = await cutAt(false);
      check(plain.b.last?.power === FAMILIES.eclipsecut.quickDamage && (await ground(0, 24)).here.burning === 0, 'Eclipse Edge wipes the fire off its way', `${plain.b.last?.power}`);
      const ate = await cutAt(true);
      check(ate.e.swallowed >= 1 && ate.lost <= 0.5 && (ate.b.last?.power ?? 0) >= FAMILIES.eclipsecut.quickDamage, 'it swallows an arrow', `${ate.e.swallowed} swallowed, lost ${ate.lost.toFixed(1)} hp`);
      await reset('katana', { god: false });
      const puncher = await spawn('striker', 0, 27);
      const max = (await state()).player.hp;
      await cast('eclipsecut', 0, 18);
      await step(8);
      await run(`__a.blades.strikeHero(20, 0, 27, ${puncher})`);
      check(max - (await state()).player.hp > 1, 'it stops no blade');

      await reset('greataxe', { god: false });
      await spawn('sentinel', 0, 26.2);
      await cast('noon', 0, 26);
      await step(40);
      const low = (await edge()).noon;
      for (let i = 0; i < 4; i++) {
        await run("__a.cast('bolt')");
        await step(96);
      }
      const high = (await edge()).noon;
      check(low.power < 0.2 && high.damage > low.damage + 0.12, 'High Noon climbs through the fight', `×${low.damage.toFixed(2)} → ×${high.damage.toFixed(2)}`);
      await cast('faultline', 0, 18);
      await step(12);
      await run('__a.blades.strikeHero(8, 0, 26)');
      await step(2);
      check((await blades()).running?.id === 'faultline', 'a light hit does not break a tell under it');
      await step(300);
      const spentNoon = (await edge()).noon;
      check(spentNoon.left === 0 && spentNoon.out > 0 && spentNoon.damage < 1, 'then it burns out: weaker for a while', `×${spentNoon.damage}`);
    }

    if (want('air')) {
      await reset('katana');
      await run("__a.training.playstyle('thunder')");
      await step(20);
      const rise = async (key: string | null): Promise<{ top: number; along: number; hung: number }> => {
        await run("(() => { __a.teleport(0, 30); __a.arts.face(Math.PI); })()");
        await step(40);
        const from = await hero();
        if (key) await page.keyboard.down(key);
        await page.keyboard.press('KeyR');
        let top = 0;
        let along = 0;
        let hung = 0;
        for (let i = 0; i < 80; i++) {
          await step(1);
          const p = await hero();
          if (p.y - from.y > top) [top, along] = [p.y - from.y, Math.hypot(p.x - from.x, p.z - from.z)];
          if (p.y - from.y > 4.2) hung++;
        }
        if (key) await page.keyboard.up(key);
        await step(90);
        return { top, along, hung };
      };
      const up = await rise(null);
      check(Math.abs(up.top - 4.4) < 0.15 && up.along < 0.05 && up.hung >= 20, 'Skyward (R): straight up and a moment at the top', `${up.top.toFixed(2)} m, ${up.hung} frames there`);
      const lean = await rise('KeyW');
      const angle = (Math.atan2(lean.along, lean.top) * 180) / Math.PI;
      check(angle > 5 && angle < 16, 'with W it leans about ten degrees', `${angle.toFixed(1)}° when it is highest`);
      const id = await spawn('sentinel', 0, 24);
      await run("(() => { __a.teleport(0, 30); __a.arts.face(Math.PI); })()");
      await step(40);
      await cast('skyward', 0, 24);
      await step(36);
      const high = (await hero()).y;
      await cast('thunderstep', 0, 24);
      await until((b) => b.running === null, 60);
      const [p, e] = [await hero(), (await state()).enemies.find((x) => x.id === id)!];
      check(high - p.y > 3.5 && Math.hypot(p.x - e.pos.x, p.z - e.pos.z) < 3 && ((await blades()).last?.hits ?? 0) === 1, 'Thunderstep comes down through the target and ends beside it', `${(high - p.y).toFixed(1)} m down, ${Math.hypot(p.x - e.pos.x, p.z - e.pos.z).toFixed(1)} m from it`);
      check((await foe(id)).stagger > 0.2, 'and stuns it', `${(await foe(id)).stagger.toFixed(2)} s`);
      await step(120);
      await cast('skyward', 0, 24);
      await step(36);
      await cast('flashcut', 0, 24);
      await until((b) => b.running === null, 80);
      await run("(() => { __a.teleport(0, 30); __a.arts.face(Math.PI); })()");
      await step(60);
      const t0 = await cast('skyward', 0, 24);
      await step(30);
      const falls = await cast('skyclap', 0, 24);
      const took = await until((b) => b.running === null, 90);
      check(t0 && falls && took < 32, 'Skyclap from the air has no leap in it', `${(took / 60).toFixed(2)} s against ${(FAMILIES.skyclap.tell + FAMILIES.skyclap.air).toFixed(2)} s from the ground`);
      await step(90);
      const refused = await run<{ silence: boolean }>(`(async () => {
        const go = (id) => __a.cast(id, { target: { x: 0, z: 24 } });
        await go('skyward'); await __a.step(30, { render: false });
        await go('silence'); await __a.step(2, { render: false });
        return { silence: __a.blades.state().running?.id !== 'silence' };
      })()`);
      check(refused.silence, 'Silence still needs footing');
      await step(120);
      await shot('air');
    }

    if (want('winter')) {
      await reset('katana');
      const wet = await spawn('striker', 0.6, 26.4);
      const dryOne = await spawn('striker', -1.2, 26.6);
      const past = await spawn('striker', 0, 22.6);
      await run(`__a.elements.status(${wet}, 'soaked')`);
      await cast('winteredge', 0, 18);
      await step(18);
      check((await damage()) === 0, "Winter's Edge: nothing during its 0.32 s tell");
      await until((b) => b.running === null);
      check((await foeState(wet)).statuses.frozen > 0 && !((await foeState(dryOne)).statuses.frozen > 0) && (await foeState(dryOne)).statuses.chilled > 0, 'the soaked one freezes, the dry one is chilled');
      check((await foe(past)).poise >= 24 && (await blades()).last?.hits === 2, 'it does not reach past 5 m');
      await reset('katana');
      await run("__a.elements.paint('tide', 0, 27, 3)");
      await cast('winteredge', 0, 18);
      await until((b) => b.running === null);
      await step(30);
      const spikes = await run<Array<{ kind: string }>>('__a.elements.cover()');
      check((await ground(0, 27)).here.ice > 0.5 && spikes.some((c) => c.kind === 'ice'), 'a pool turns to ice and stands up in spikes');
    }

    if (want('lock')) {
      for (const sandbox of [false, true]) {
        if (sandbox) {
          await run(`(__a.resume(), __a.start({ sandbox: true, weapon: 'katana' }))`);
          await waitForPlaying(page, { timeout: 120_000 });
          await debug(page, '__a.builds.plain(true)');
          await run('(async () => { __a.pause(); await __a.step(20); })()');
        }
        const wrong: string[] = [];
        for (const weapon of ['katana', 'longsword', 'twinblades', 'greataxe', 'spear', 'staff', 'wand', 'runehands', 'bow']) {
          await run(`__a.builds.wield('${weapon}')`);
          for (const art of [...KATANA, ...LONGSWORD, ...Object.keys(GUARD_HANDS), ...Object.values(OTHERS).flat()]) {
            const mine = (weapon === 'katana' && KATANA.includes(art)) || (weapon === 'longsword' && LONGSWORD.includes(art)) || (GUARD_HANDS[art] ?? (Object.values(OTHERS).flat().includes(art as SpellId) ? handsOf(art as SpellId) : [])).includes(weapon);
            const slotted = await run<boolean>(`__a.loadout.set(${SLOT_CATEGORY[art as SpellId] === 'buff' ? 7 : art in GUARD_HANDS ? 6 : 0}, '${art}')`);
            const casts = mine ? true : await run<boolean>(`__a.cast('${art}')`);
            if (slotted !== mine || casts !== mine) wrong.push(`${weapon} ${art}`);
          }
          await run('__a.loadout.reset()');
        }
        check(wrong.length === 0, `${sandbox ? 'sandbox' : 'Training Grounds'}: only its own weapon slots and casts a blade or guard skill`, wrong.join(', '));
      }
      await run(`(__a.resume(), __a.start({ training: true, weapon: 'katana' }))`);
      await waitForPlaying(page, { timeout: 120_000 });
      await debug(page, '__a.builds.plain(true)');
      await run(`(async () => { __a.training.toggle('noCooldowns', true); __a.training.toggle('infiniteFocus', true); __a.training.panel(false); __a.pause(); await __a.step(60); })()`);
    }

    if (want('flat')) {
      await reset('katana');
      const gpu = (): Promise<Gpu> => run<Gpu>('__a.vfx.stats()');
      const volley = (n: number): Promise<unknown> =>
        run(`(async () => {
          const ids = ${JSON.stringify([...KATANA.map((id) => [id, 'katana']), ...LONGSWORD.map((id) => [id, 'longsword']), ...Object.entries(OTHERS).flatMap(([w, list]) => list.map((id) => [id, w]))])};
          for (let i = 0; i < ${n}; i++) {
            const [id, weapon] = ids[i % ids.length];
            __a.builds.wield(weapon);
            __a.teleport(0, 30); __a.arts.face(Math.PI);
            __a.cast(id, { target: { x: 0, z: 25 }, charge: 0.3 });
            if (id === 'stillwater' || id === 'oath') { await __a.step(8, { render: false }); __a.blades.strikeHero(10, 0, 26); }
            for (let k = 0; k < 12; k++) await __a.step(6, { render: k % 4 === 1 });
          }
        })()`);
      const settle = (): Promise<unknown> => run('(async () => { await __a.step(640, { render: false }); __a.training.reset(); __a.elements.clear(); __a.teleport(0, 30); await __a.step(40); })()');
      await spawn('striker', 0, 25);
      await spawn('sentinel', 2.5, 24);
      await volley(8 + Object.values(OTHERS).flat().length * 2);
      await volley(24);
      await settle();
      const a = await gpu();
      const links = await run<number>('window.__links');
      await volley(100);
      await settle();
      const b = await gpu();
      const line = `geometries ${a.geometries}→${b.geometries}, textures ${a.textures}→${b.textures}, programs ${a.programs}→${b.programs}, materials ${a.materials}→${b.materials}, objects ${a.objects}→${b.objects}`;
      check(b.geometries - a.geometries <= 2 && b.textures === a.textures && b.programs === a.programs && b.materials <= a.materials && b.objects <= a.objects, '100 casts leave nothing behind', line);
      check((await run<number>('window.__links')) === links, 'and link no shader program');
    }

    const real = errors.filter((e) => !/favicon|ERR_ABORTED/.test(e));
    check(real.length === 0, 'no console errors', real.slice(0, 3).join(' | '));
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(failed ? 'BLADES FAIL' : 'BLADES PASS');
  process.exit(failed ? 1 : 0);
}

void main();
