/**
 * Rivals (#82): duels in the Training Grounds against a computer opponent with the
 * player's own skills. Production preview, fixed steps.
 *
 * Usage: npm run rivals:check   (RIVALS_ONLY=both,guards,interrupt,dodge,cleave,summary,clean,styles,play  RIVALS_SEEDS=6  RIVALS_LEVEL=middle  RIVALS_SHOTS=0)
 *  - panel:   the Duel tab with the real mouse: rival, level, start, end, and nothing goes on without a duel
 *  - both:    a cast costs the rival its own Focus and cooldown and not the player's; blows hurt both ways
 *  - guards:  the player's parry turns the rival's blow, the rival's turns the player's
 *  - interrupt: struck in the wind-up a third of the cooldown is left and the Focus is back; on its way or gone off it costs all of it; an aim costs nothing (#258)
 *  - dodge:   a perfect dodge, by either side, slows only the attacker's body for a moment, never the duel (#259)
 *  - cleave:  no guard, dome or raised wall holds a Cleave; a side-step does; a rival with a full gauge uses it (#257)
 *  - summary: the numbers add up to the health that was lost; the main save is untouched
 *  - clean:   several duels leave GPU resources and physics bodies as they were
 *  - styles:  every playstyle and pair takes the field and uses its bar
 *  - versus:  one style against another, sides swapped every other duel: who wins, and with what (RIVALS_PAIRS=thunder:plain, RIVALS_FIRST=1 for the first seed; not in the default run)
 *  - play:    mashing against weaving over seeds (not in the default run: some minutes)
 */
import type { Page } from '@playwright/test';
import { RIVALS } from './lib/rivalPilots';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { PAIRS, PLAYSTYLES } from '../src/training/presets';

const DEFAULT = ['panel', 'both', 'guards', 'interrupt', 'dodge', 'cleave', 'summary', 'clean', 'styles'];
const only = (process.env.RIVALS_ONLY ?? '').split(',').filter(Boolean);
const runs = (part: string): boolean => (only.length ? only.includes(part) : DEFAULT.includes(part));
const seeds = Number(process.env.RIVALS_SEEDS ?? 6);
const shots = process.env.RIVALS_SHOTS !== '0';
let failed = 0;
const check = (ok: boolean, line: string): void => {
  if (!ok) failed++;
  console.log(`${ok ? '  ✓' : '  ✗'} ${line}`);
};

interface Row { art: string; damage: number; hits: number; casts: number }
interface State {
  phase: string;
  round: number;
  wins: { player: number; rival: number } | null;
  seconds: number;
  rival: { hp: number; maxHp: number; focus: number; bar: (string | null)[]; cooldowns: Record<string, number>; pos: { x: number; z: number }; dead: boolean; left: string[] } | null;
  player: { hp: number; maxHp: number; focus: number; dead: boolean };
  ledgers: { player: Row[]; rival: Row[] } | null;
  defence: Record<'player' | 'rival', { perfect: number; defended: number; taken: number; caughtOpen: number; damage: number }> | null;
  summary: { won: boolean; player: { damage: number }; rival: { damage: number } } | null;
}

const preview = await startPreview(Number(process.env.RIVALS_PORT ?? 4261));
const browser = await launchChromium();

async function enter(seed = 17): Promise<{ page: Page; errors: string[]; d: <T>(js: string) => Promise<T>; step: (n: number) => Promise<void>; state: () => Promise<State> }> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  const d = <T,>(js: string): Promise<T> => debug<T>(page, js);
  await openGame(page, preview.url, `play=1&training=1&seed=${seed}&debug=1&mute=1&quality=low`);
  await waitForPlaying(page);
  await d(`(() => { __a.training.panel(false); __a.pause(); })()`);
  return { page, errors, d, step: (n) => d(`__a.step(${n}, { render: false })`), state: () => d<State>(`__a.rival.state()`) };
}
type World = Awaited<ReturnType<typeof enter>>;

async function begin(w: World, mine: string, theirs: string, level = 'middle', idle = true): Promise<void> {
  await w.d(`__a.training.playstyle('${mine}')`);
  if (!(await w.d<boolean>(`__a.rival.start('${theirs}', '${level}')`))) throw new Error(`no duel against ${theirs}`);
  await w.d(`__a.rival.force({ idle: ${idle} })`);
  await w.step(105);
}
/** The rival walks up (or is set down) `far` metres in front of the player. */
const setRival = (w: World, far: number): Promise<unknown> => w.d(`(() => { const s = __a.rival.state(); __a.rival.force({ at: { x: s.player.x, z: s.player.z - ${far} } }); })()`);
const press = (art: string, x = 'v.foe.x', z = 'v.foe.z'): string => `(() => { let done = false; __a.rival.pilot((v) => { if (done || v.busy) return null; done = true; return { press: '${art}', hold: 0.05, aimX: ${x}, aimZ: ${z} }; }); })()`;

try {
  if (runs('panel')) {
    console.log('the panel');
    const w = await enter();
    await w.d(`(() => { __a.training.panel(true); __a.pause(false); })()`);
    await w.page.click('[data-tab="duel"]');
    await w.page.click('[data-rival="noon"]');
    await w.page.click('[data-level="easy"]');
    if (shots) await w.page.screenshot({ path: '.shots/rivals/panel.png' });
    await w.page.click('[data-act="duel"]');
    await w.page.waitForFunction(() => (window as unknown as { __aurelith: { rival: { state(): { phase: string } } } }).__aurelith.rival.state().phase === 'fight', null, { timeout: 15000 });
    const on = await w.d<{ name: string; level: string; label: string }>(`(() => { const s = __a.rival.state(); return { name: s.rival.name, level: s.level, label: document.querySelector('[data-act="duel"]').textContent }; })()`);
    check(on.name === 'Pride of Noon' && on.level === 'easy', `two clicks and a start: ${on.name}, ${on.level}; the button now says “${on.label}”`);
    await w.page.click('[data-act="duel"]');
    const off = await w.state();
    check(off.phase === 'none' && !(await w.page.locator('.duel-bar').isVisible()), 'and ends it again');
    check(w.errors.length === 0, `no page errors ${w.errors[0]?.slice(0, 200) ?? ''}`);
    await w.page.close();
  }

  if (runs('both')) {
    console.log('both ways');
    const w = await enter();
    await begin(w, 'thunder', 'plain');
    const a = await w.state();
    check(a.phase === 'fight', `the round is on (${a.phase}), rival ${Math.round(a.rival!.hp)} hp, player ${Math.round(a.player.hp)} hp`);
    await w.d(`__a.rival.force({ press: 'zoltraak' })`);
    await w.step(60);
    const b = await w.state();
    const mine = await w.d<number>(`__a.state().cooldowns.zoltraak ?? 0`);
    check(b.rival!.focus < a.rival!.focus && mine === 0 && b.player.focus >= a.player.focus - 0.01, `the rival's Zoltraak costs it ${(a.rival!.focus - b.rival!.focus).toFixed(1)} Focus, the player none; the player's own cooldown stays ${mine}`);
    check(b.player.hp < a.player.hp, `it hurts the player: ${Math.round(a.player.hp)} → ${Math.round(b.player.hp)}`);
    if (shots) await w.page.screenshot({ path: '.shots/rivals/both.png' });
    await setRival(w, 8);
    await w.d(press('flashcut'));
    await w.step(60);
    const c = await w.state();
    check(c.rival!.hp < b.rival!.hp, `the player's Flashcut hurts the rival: ${Math.round(b.rival!.hp)} → ${Math.round(c.rival!.hp)}`);
    check((c.rival!.cooldowns.zoltraak ?? 0) === 0 || c.rival!.focus >= b.rival!.focus, 'and costs the rival nothing');
    check(w.errors.length === 0, `no page errors ${w.errors[0]?.slice(0, 200) ?? ''}`);
    await w.page.close();
  }

  if (runs('guards')) {
    console.log('guards');
    const w = await enter(5);
    await begin(w, 'oath', 'oath');
    await setRival(w, 3);
    await w.step(2);
    // #221: only a shield parries, so both carry one. The rival's Sunder; the player parries as it lands.
    let turned = false;
    for (let wait = 14; wait <= 34 && !turned; wait += 2) {
      await begin(w, 'oath', 'oath');
      await setRival(w, 3);
      await w.step(2);
      const before = await w.state();
      await w.d(`__a.rival.force({ press: 'sunder' })`);
      await w.step(wait);
      await w.d(press('parry'));
      await w.step(60);
      const after = await w.state();
      turned = after.defence!.player.perfect > 0 && after.player.hp >= before.player.hp - 0.5;
      if (turned) check(true, `the player's Parry ${wait} frames after the rival began its Sunder turns it (perfect ${after.defence!.player.perfect})`);
    }
    if (!turned) check(false, "the player's Parry turned none of the rival's Sunders");
    turned = false;
    for (let wait = 14; wait <= 34 && !turned; wait += 2) {
      await begin(w, 'oath', 'oath');
      await setRival(w, 3);
      await w.step(2);
      const before = await w.state();
      await w.d(press('sunder'));
      await w.step(wait);
      await w.d(`__a.rival.force({ press: 'parry' })`);
      await w.step(60);
      const after = await w.state();
      turned = after.defence!.rival.perfect > 0 && after.rival!.hp >= before.rival!.hp - 0.5;
      if (turned) check(true, `the rival's Parry ${wait} frames after the player's Sunder turns it (perfect ${after.defence!.rival.perfect})`);
    }
    if (!turned) check(false, "the rival's Parry turned none of the player's Sunders");
    check(w.errors.length === 0, `no page errors ${w.errors[0]?.slice(0, 200) ?? ''}`);
    await w.page.close();
  }

  if (runs('interrupt')) {
    console.log('interruptions (#258)');
    const w = await enter(7);
    interface Now { cooldown: number; focus: number; phase: string; id: string | null }
    const now = (art: string): Promise<Now> => w.d(`(() => { const s = __a.state(), p = __a.rival.state().player; return { cooldown: s.cooldowns['${art}'] ?? 0, focus: p.focus, phase: p.doing.phase, id: p.doing.id }; })()`);
    /** Press it, wait for that phase, be struck; what is left of it right after. */
    const cut = async (style: string, art: string, wait: 'windup' | 'gone', blow: string): Promise<{ whole: number; spent: number; left: number; back: number }> => {
      await begin(w, style, 'oath');
      const before = await now(art);
      await w.d(press(art));
      let at = await now(art);
      for (let i = 0; i < 60 && !(at.id === art && (wait === 'windup' ? at.phase === 'windup' : at.phase !== 'windup' && at.phase !== 'idle')); i++) {
        await w.step(1);
        at = await now(art);
      }
      await w.step(wait === 'windup' ? 3 : 1);
      at = await now(art);
      await w.d(blow);
      const after = await now(art);
      return { whole: at.cooldown, spent: before.focus - at.focus, left: after.cooldown, back: after.focus - at.focus };
    };
    const say = (c: { whole: number; spent: number; left: number; back: number }): string => `${c.whole.toFixed(1)} s → ${c.left.toFixed(1)} s, ${c.spent.toFixed(0)} Focus spent, ${c.back.toFixed(0)} back`;
    const third = (c: { whole: number; spent: number; left: number; back: number }): boolean => c.whole > 1.6 && Math.abs(c.left - c.whole / 3) < 0.12 && c.spent > 1 && Math.abs(c.back - c.spent) < 1.5;
    const none = (c: { whole: number; spent: number; left: number; back: number }): boolean => c.whole > 1.6 && c.left > c.whole - 0.1 && c.spent > 1 && c.back < 0.5;
    const tell = await cut('thunder', 'flashcut', 'windup', `__a.blades.strikeHero(12, 0, 26)`);
    check(third(tell), `Flashcut, struck as the hand goes to the hilt: ${say(tell)}`);
    const dash = await cut('thunder', 'flashcut', 'gone', `__a.guards.stunHero(0.5)`);
    check(none(dash), `Flashcut, stopped on its way: ${say(dash)}`);
    const quake = await cut('thunder', 'skyclap', 'windup', `__a.guards.stunHero(0.5)`);
    check(third(quake), `Skyclap, stunned in the wind-up: ${say(quake)}`);
    // A third hold within 8 s takes no hold at all (`StunGuard`): let the first two be forgotten.
    await w.step(520);
    // A stack (Zoltraak itself leaves at once: there is nothing to break).
    await begin(w, 'plain', 'oath');
    const full = await now('zoltrain');
    await w.d(press('zoltrain'));
    let cast = await now('zoltrain');
    for (let i = 0; i < 30 && !(cast.id === 'zoltrain' && cast.phase === 'windup'); i++) {
      await w.step(1);
      cast = await now('zoltrain');
    }
    await w.d(`__a.guards.stunHero(0.5)`);
    const freed = await now('zoltrain');
    check(cast.phase === 'windup' && cast.focus < full.focus - 1 && Math.abs(freed.focus - full.focus) < 1.5 && freed.cooldown <= 0.51, `Barrage, stunned in the wind-up: Focus ${full.focus.toFixed(0)} → ${cast.focus.toFixed(0)} → ${freed.focus.toFixed(0)}, the next stack in ${freed.cooldown.toFixed(2)} s`);
    // Only aimed: nothing is spent, and it goes off once they are free.
    await begin(w, 'plain', 'oath');
    await w.d(`(() => { __a.rival.pilot(null); __a.settings.set('controls.castMode', 'click'); })()`);
    await w.page.mouse.move(640, 250);
    const calm = await now('zoltraak');
    await w.page.keyboard.press('KeyQ');
    await w.step(6);
    await w.d(`__a.guards.stunHero(0.5)`);
    const held = await now('zoltraak');
    await w.step(45);
    await w.page.mouse.click(640, 250);
    await w.step(3);
    const shot = await now('zoltraak');
    check(held.cooldown === 0 && held.focus >= calm.focus - 0.5 && shot.focus < calm.focus - 1, `an aim that is only shown costs nothing (${held.cooldown.toFixed(1)} s, ${(calm.focus - held.focus).toFixed(0)} Focus) and goes off afterwards (${(calm.focus - shot.focus).toFixed(0)} Focus)`);
    check(w.errors.length === 0, `no page errors ${w.errors[0]?.slice(0, 200) ?? ''}`);
    await w.page.close();
  }

  if (runs('dodge')) {
    console.log('a perfect dodge (#259)');
    const w = await enter(13);
    interface Side { x: number; z: number; lag: number; perfects: number; hp: number }
    const both = (): Promise<{ player: Side; rival: Side }> => w.d(`(() => { const s = __a.rival.state(); return { player: { ...s.player }, rival: { ...s.rival.pos, lag: s.rival.lag, perfects: s.rival.perfects, hp: s.rival.hp } }; })()`);
    const run = `__a.rival.pilot((v) => ({ moveX: 1, moveZ: 0 }))`;
    /** How far the player runs in a third of a second, once at full speed. */
    const pace = async (): Promise<number> => {
      const a = await both();
      await w.step(20);
      const b = await both();
      return Math.hypot(b.player.x - a.player.x, b.player.z - a.player.z);
    };
    await begin(w, 'plain', 'thunder');
    await w.d(run);
    await w.step(40);
    const free = await pace();
    for (const [mine, theirs, art, far] of [['plain', 'thunder', 'zoltraak', 11], ['thunder', 'plain', 'flashcut', 7]] as const) {
      // The rival steps out of the player's skill, as late as it can.
      let done = false;
      for (let wait = 4; wait <= 44 && !done; wait += 2) {
        await begin(w, mine, theirs);
        await setRival(w, far);
        await w.step(2);
        const was = await both();
        await w.d(press(art));
        await w.step(wait);
        await w.d(`__a.rival.force({ evade: true })`);
        for (let i = 0; i < 12 && !done; i++) {
          await w.step(1);
          done = (await both()).rival.perfects > was.rival.perfects;
        }
        if (!done) continue;
        const at = await both();
        check(at.player.lag > 0.5 && at.rival.lag === 0 && at.rival.hp === was.rival.hp, `the rival steps out of ${art} at the last moment (${wait} frames in): the player lags ${at.player.lag.toFixed(2)} s, the rival not`);
        if (shots) await w.d(`__a.step(6)`).then(() => w.page.screenshot({ path: `.shots/rivals/dodge-${art}.png` }));
        await w.step(40);
        check((await both()).player.lag === 0, 'and is free again before a second is over');
      }
      if (!done) check(false, `the rival never dodged ${art} perfectly, whenever it stepped aside`);
      // And the other way round.
      done = false;
      for (let wait = 4; wait <= 44 && !done; wait += 2) {
        await begin(w, theirs, mine);
        await setRival(w, far);
        await w.step(2);
        const was = await both();
        await w.d(`__a.rival.force({ press: '${art}' })`);
        await w.step(wait);
        await w.d(`(() => { let gone = false; __a.rival.pilot(() => { if (gone) return null; gone = true; return { evade: true, evadeX: 1, evadeZ: 0 }; }); })()`);
        for (let i = 0; i < 12 && !done; i++) {
          await w.step(1);
          done = (await both()).player.perfects > was.player.perfects;
        }
        if (!done) continue;
        const at = await both();
        const crit = await w.d<{ critArmed: boolean; witch: number }>(`__a.verbs.state()`);
        await w.d(run);
        await w.step(10);
        const ran = await pace();
        check(at.rival.lag > 0.5 && at.player.lag === 0 && crit.critArmed && crit.witch > 1, `the player out of the rival's ${art}: the rival lags ${at.rival.lag.toFixed(2)} s, the player keeps the look and the sharpened blow`);
        check(ran > free * 0.8, `and runs at full speed (${ran.toFixed(2)} m in 20 frames, ${free.toFixed(2)} before)`);
      }
      if (!done) check(false, `the player never dodged the rival's ${art} perfectly`);
    }
    // What the lag does to somebody who runs.
    await begin(w, 'plain', 'thunder');
    await w.d(run);
    await w.step(40);
    await w.d(`__a.rival.force({ lag: true })`);
    const slow = await pace();
    check(slow < free * 0.45 && slow > free * 0.15, `a body that lags runs ${slow.toFixed(2)} m instead of ${free.toFixed(2)}`);
    // Too early is no perfect dodge.
    await begin(w, 'plain', 'thunder');
    await setRival(w, 11);
    const early = await both();
    await w.d(`__a.rival.force({ evade: true })`);
    await w.step(20);
    await w.d(press('zoltraak', String(early.rival.x), String(early.rival.z)));
    await w.step(60);
    check((await both()).rival.perfects === early.rival.perfects, 'whoever has long been gone from there gets nothing for it');
    check(w.errors.length === 0, `no page errors ${w.errors[0]?.slice(0, 200) ?? ''}`);
    await w.page.close();
  }

  if (runs('cleave')) {
    console.log('cleave (#257)');
    const w = await enter(9);
    /** Damage a level slash (or one of that tilt) does to a rival who was told to do `prepare` first. */
    const cut = async (theirs: string, prepare: string, wait: number, roll = 0, far = 10): Promise<{ lost: number; after: State }> => {
      await begin(w, 'thunder', theirs);
      await setRival(w, far);
      await w.step(2);
      if (prepare) await w.d(prepare);
      await w.step(wait);
      const before = await w.state();
      await w.d(`(() => { const p = __a.rival.state().rival.pos; __a.aim.hang(${roll}, p.x, p.z); })()`);
      await w.step(70);
      const after = await w.state();
      return { lost: before.rival!.hp - after.rival!.hp, after };
    };
    const open = await cut('oath', '', 2);
    check(open.lost > 100, `nothing held up: ${Math.round(open.lost)} of ${Math.round(open.after.rival!.maxHp)} health`);
    const held: [string, string, string, number][] = [
      ['Parry', 'oath', `__a.rival.force({ press: 'parry', hold: 3 })`, 24],
      ['Parry, met in time', 'oath', '', 0],
      ['Rune Mirror', 'plain', `__a.rival.force({ press: 'mirror', hold: 3 })`, 24],
      ['Cloister', 'plain', `__a.rival.force({ press: 'cloister' })`, 50],
    ];
    for (const [name, style, prepare, wait] of held) {
      if (!prepare) {
        // Raised a moment before the slash is there: 0.5 s of hanging and 0.18 s of flight.
        await begin(w, 'thunder', style);
        await setRival(w, 10);
        await w.step(2);
        const before = await w.state();
        await w.d(`(() => { const p = __a.rival.state().rival.pos; __a.aim.hang(0, p.x, p.z); })()`);
        await w.step(30);
        await w.d(`__a.rival.force({ press: 'parry', hold: 3 })`);
        await w.step(50);
        const lost = before.rival!.hp - (await w.state()).rival!.hp;
        check(lost > 100, `${name}: broken, ${Math.round(lost)} health`);
        continue;
      }
      const { lost } = await cut(style, prepare, wait);
      check(lost > 100, `${name}: broken, ${Math.round(lost)} health`);
    }
    const close = await cut('oath', '', 2, 0, 1.3);
    check(close.lost > 100, `at arm's length: ${Math.round(close.lost)} health`);
    for (const wall of ['glacier', 'upheaval']) {
      const { lost } = await cut('oath', `(() => { const s = __a.rival.state(); __a.cast('${wall}', { target: { x: s.player.x, z: s.player.z - 5 } }); })()`, 80);
      const covers = await w.d<number>(`__a.elements.state().covers`);
      check(covers === 0 && lost > 100, `${wall} between them: cut down (${covers} left), ${Math.round(lost)} health behind it`);
    }
    // Upright, and one step to the side as it hangs.
    await begin(w, 'thunder', 'oath');
    await setRival(w, 10);
    await w.step(2);
    const before = await w.state();
    await w.d(`(() => { const s = __a.rival.state(); __a.aim.hang(Math.PI / 2, s.rival.pos.x, s.rival.pos.z); __a.rival.force({ at: { x: s.rival.pos.x + 1.5, z: s.rival.pos.z } }); })()`);
    await w.step(70);
    check((await w.state()).rival!.hp === before.rival!.hp, 'upright: a step and a half to the side, and it goes by');
    // The rival's own, against a player who stands there.
    await begin(w, 'oath', 'thunder', 'middle', false);
    await setRival(w, 9);
    await w.d(`__a.rival.pilot(() => null)`);
    await w.d(`__a.rival.force({ cleave: true })`);
    let casts = 0;
    for (let i = 0; i < 12 && !casts; i++) {
      await w.step(30);
      casts = (await w.state()).ledgers!.rival.find((r) => r.art === 'cleave')?.casts ?? 0;
    }
    await w.step(40);
    const row = (await w.state()).ledgers!.rival.find((r) => r.art === 'cleave');
    check(casts > 0 && (row?.damage ?? 0) > 100, `a rival with a full gauge draws its own: ${row?.casts ?? 0} cast, ${Math.round(row?.damage ?? 0)} damage to a player who stands there`);
    check(w.errors.length === 0, `no page errors ${w.errors[0]?.slice(0, 200) ?? ''}`);
    await w.page.close();
  }

  if (runs('summary')) {
    console.log('summary');
    const w = await enter(23);
    const save = await w.d<string | null>(`localStorage.getItem('aurelith.save.v1')`);
    await begin(w, 'oath', 'thunder', 'hard', false);
    // Health is watched from outside, frame by frame, and compared with the ledger.
    await w.d(`(() => { const lost = { player: 0, rival: 0 }; let last = null; window.__lost = lost; __a.rival.pilot((v) => (v.basicReady ? { basic: true, moveX: v.foe.x - v.x, moveZ: v.foe.z - v.z } : { moveX: v.foe.x - v.x, moveZ: v.foe.z - v.z })); })()`);
    let end = await w.state();
    for (let i = 0; i < 200 && end.phase !== 'over'; i++) {
      await w.step(60);
      end = await w.state();
    }
    check(end.phase === 'over' && end.summary !== null, `the duel is decided after ${Math.round(end.seconds)} s, ${end.wins?.player} : ${end.wins?.rival}`);
    const sum = (rows: Row[]): number => rows.reduce((n, r) => n + r.damage, 0);
    if (end.summary && end.ledgers) {
      check(Math.abs(sum(end.ledgers.rival) - end.summary.rival.damage) < 0.01, `the rival's skills add up: ${end.ledgers.rival.map((r) => `${r.art} ${Math.round(r.damage)}`).join(', ')}`);
      // Whoever lost a round lost all of their health in it; nobody here heals.
      const least = end.wins!.rival * end.player.maxHp;
      check(end.summary.rival.damage >= least - 1 && end.summary.rival.damage <= least + end.player.maxHp * 1.6, `${Math.round(end.summary.rival.damage)} damage against ${end.wins!.rival} rounds of ${end.player.maxHp} health`);
    }
    const panel = await w.page.locator('.duel-summary').isVisible();
    check(panel, 'the summary is on the screen');
    await w.d(`__a.step(2)`);
    if (shots) await w.page.screenshot({ path: '.shots/rivals/summary.png' });
    await w.d(`__a.rival.pilot(null)`);
    await w.d(`__a.rival.stop()`);
    check((await w.d<string | null>(`localStorage.getItem('aurelith.save.v1')`)) === save, 'the main save is untouched');
    check(w.errors.length === 0, `no page errors ${w.errors[0]?.slice(0, 200) ?? ''}`);
    await w.page.close();
  }

  if (runs('clean')) {
    console.log('nothing left behind');
    const w = await enter(3);
    const measure = async (): Promise<{ geometries: number; textures: number; bodies: number; colliders: number; enemies: number }> => {
      await w.step(400);
      await w.d(`__a.step(3)`);
      return w.d(`(() => { const p = __a.perf(); const s = __a.physics.stats(); return { geometries: p.geometries, textures: p.textures, bodies: s.bodies, colliders: s.colliders ?? 0, enemies: __a.state().enemies.length }; })()`);
    };
    const round = async (): Promise<void> => {
      for (const [mine, theirs] of [['thunder', 'winter'], ['plain', 'thousand']]) {
        await begin(w, mine, theirs, 'hard', false);
        await w.d(`__a.step(600)`);
        await w.d(`__a.rival.stop()`);
      }
    };
    // Two rounds fill the pools that grow with use; from then on nothing may.
    await round();
    await round();
    const first = await measure();
    const seen: number[] = [first.geometries];
    let last = first;
    const rounds = Number(process.env.RIVALS_ROUNDS ?? 3);
    for (let i = 0; i < rounds; i++) {
      await round();
      last = await measure();
      seen.push(last.geometries);
    }
    check(last.enemies === 0, 'nobody is left standing');
// A leak grows with every round. An effect drawn for the first time ever adds one now and then: 28 duels in a row added
    // three in all, with nine rounds between them where nothing changed.
    const grew = seen.slice(1).filter((n, i) => n > seen[i]).length;
    check(grew <= Math.ceil(rounds / 3) && last.geometries - first.geometries <= 1 + rounds && last.textures <= first.textures, `GPU: ${seen.join(' → ')} geometries, ${first.textures} → ${last.textures} textures over ${rounds * 2} more duels`);
    check(last.bodies === first.bodies && last.colliders === first.colliders, `physics: ${first.bodies} → ${last.bodies} bodies, ${first.colliders} → ${last.colliders} colliders`);
    check(w.errors.length === 0, `no page errors ${w.errors[0]?.slice(0, 200) ?? ''}`);
    await w.page.close();
  }

  if (runs('styles')) {
    console.log('every style takes the field');
    const w = await enter(11);
    for (const style of [...PLAYSTYLES, ...PAIRS]) {
      await begin(w, 'oath', style.id, 'hard', false);
      // The player only walks about and cannot fall.
      await w.d(`(() => { let t = 0; __a.rival.pilot((v) => { t += 1 / 60; return { moveX: Math.sin(t * 0.7), moveZ: Math.cos(t * 0.9) }; }); })()`);
      const used = new Map<string, Row>();
      let seconds = 0;
      let bar: (string | null)[] = [];
      while (seconds < 40) {
        await w.step(300);
        seconds += 5;
        const s = await w.state();
        bar = s.rival?.bar ?? bar;
        for (const r of s.ledgers?.rival ?? []) used.set(r.art, r);
        // Enough of the bar seen: on to the next.
        if (s.phase === 'over' || (!process.env.RIVALS_LONG && [...used.values()].filter((r) => r.casts > 0 && bar.includes(r.art)).length >= Math.min(4, bar.filter(Boolean).length - 2) && [...used.values()].some((r) => r.damage > 0))) break;
      }
      const arts = bar.filter((a): a is string => a !== null);
      const attacks = arts.filter((a) => (used.get(a)?.casts ?? 0) > 0);
      const damage = [...used.values()].reduce((n, r) => n + r.damage, 0);
      check(damage > 0 && attacks.length >= Math.min(4, arts.length - 2), `${style.name}: ${attacks.length} of ${arts.length} skills used, ${Math.round(damage)} damage in ${seconds} s · unused: ${arts.filter((a) => !attacks.includes(a)).join(' ') || 'none'}`);
    }
    check(w.errors.length === 0, `no page errors ${w.errors[0]?.slice(0, 200) ?? ''}`);
    await w.page.close();
  }

  if (runs('play')) {
    const level = process.env.RIVALS_LEVEL ?? 'middle';
    const pairs = (process.env.RIVALS_PAIRS ?? 'thunder:thunder,thunder:winter,oath:thunder,plain:oath').split(',').flatMap((p) => (p === 'mirror' ? PLAYSTYLES.map((s) => [s.id, s.id]) : [p.split(':')]));
    for (const [mine, theirs] of pairs) {
      for (const how of ['mash', 'weave'] as const) {
        let won = 0;
        const lines: string[] = [];
        const w = await enter(1);
        for (let seed = 1; seed <= seeds; seed++) {
          await w.d(`__a.setSeed(${seed * 101})`);
          await begin(w, mine, theirs, level, false);
          await w.d(`__a.rival.pilot((${RIVALS[how]})(${seed}))`);
          let s = await w.state();
          for (let i = 0; i < 240 && s.phase !== 'over'; i++) {
            await w.step(120);
            s = await w.state();
          }
          if (s.wins!.player > s.wins!.rival) won++;
          lines.push(`${s.wins!.player}:${s.wins!.rival}`);
          if (process.env.RIVALS_VERBOSE) {
            const top = (rows: Row[]): string => rows.slice(0, 5).map((r) => `${r.art} ${Math.round(r.damage)}/${r.hits}/${r.casts}`).join(' ');
            console.log(`    ${lines.at(-1)} ${Math.round(s.seconds)} s · me: ${top(s.ledgers!.player)} · them: ${top(s.ledgers!.rival)} · defended ${s.defence!.player.defended} (${s.defence!.player.perfect}) / ${s.defence!.rival.defended} (${s.defence!.rival.perfect})`);
          }
        }
        if (w.errors.length) check(false, `page errors: ${w.errors[0].slice(0, 200)}`);
        await w.page.close();
        console.log(`  ${mine} (${how}) against ${theirs}, ${level}: ${won} of ${seeds} won · ${lines.join(' ')}`);
      }
    }
  }
  if (runs('versus')) {
    const level = process.env.RIVALS_LEVEL ?? 'middle';
    const first = Number(process.env.RIVALS_FIRST ?? 1);
    const w = await enter(1);
    for (const pair of (process.env.RIVALS_PAIRS ?? 'thunder:plain').split(',')) {
      const [a, b] = pair.split(':');
      const tally = { duels: 0, rounds: [0, 0], won: 0, seconds: 0, close: 0, damage: [new Map<string, [number, number, number]>(), new Map<string, [number, number, number]>()], defended: [0, 0] };
      for (let seed = first; seed < first + seeds; seed++) {
        const swapped = seed % 2 === 0;
        await w.d(`__a.setSeed(${seed * 101})`);
        await begin(w, swapped ? b : a, swapped ? a : b, level, false);
        await w.d(`__a.rival.pilot((${RIVALS.weave})(${seed}))`);
        let s = await w.state();
        for (let i = 0; i < 80 && s.phase !== 'over'; i++) {
          await w.step(360);
          s = await w.state();
        }
        const mine = swapped ? 'rival' : 'player';
        const theirs = swapped ? 'player' : 'rival';
        const wins = [s.wins![mine], s.wins![theirs]];
        tally.duels++;
        tally.seconds += s.seconds;
        tally.rounds[0] += wins[0];
        tally.rounds[1] += wins[1];
        if (wins[0] > wins[1]) tally.won++;
        if (Math.min(...wins) > 0) tally.close++;
        [mine, theirs].forEach((side, i) => {
          tally.defended[i] += s.defence![side as 'player' | 'rival'].defended;
          for (const r of s.ledgers![side as 'player' | 'rival']) {
            const t = tally.damage[i].get(r.art) ?? [0, 0, 0];
            tally.damage[i].set(r.art, [t[0] + r.damage, t[1] + r.hits, t[2] + r.casts]);
          }
        });
        console.log(`    seed ${seed}${swapped ? ' (swapped)' : ''}: ${a} ${wins[0]} : ${wins[1]} ${b} · ${Math.round(s.seconds)} s`);
      }
      console.log(`VERSUS ${JSON.stringify({ a, b, ...tally, damage: tally.damage.map((m) => [...m].map(([art, v]) => [art, ...v.map(Math.round)]).sort((x, y) => Number(y[1]) - Number(x[1]))) })}`);
    }
    if (w.errors.length) check(false, `page errors: ${w.errors[0].slice(0, 200)}`);
  }
} finally {
  await closeBrowser(browser);
  await preview.stop();
}
console.log(failed ? `\n${failed} failed` : '\nrivals: all good');
process.exit(failed ? 1 : 0);
