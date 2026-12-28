/**
 * Playstyles (#106, #112): each is taken with one click in the
 * Training Grounds and played with the real keys and mouse, key by key: every
 * skill goes off, every attack hurts someone, the Ultimate empties the gauge.
 * Then the four combinations the bars are built on are played and must pay.
 *
 * Usage: npx tsx scripts/styles-check.ts   (STYLES_ONLY=noon,thunder  STYLES_COMBOS=0)
 */
import { KEY } from './lib/keys';
import type { Browser, Page } from '@playwright/test';
import { SKILL_ROLE } from '../src/game/loadout';
import { PLAYSTYLES, type Playstyle } from '../src/training/presets';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const KEYS = ['KeyQ', 'KeyE', 'KeyR', KEY.skill4, KEY.skill5] as const;
const BUFFS = [KEY.buff1, KEY.buff2, KEY.buff3] as const;
const only = (process.env.STYLES_ONLY ?? '').split(',').filter(Boolean);
let failed = 0;
const check = (ok: boolean, text: string): void => {
  if (!ok) failed++;
  console.log(`${ok ? '  ✓' : '  ✗'} ${text}`);
};

interface World {
  d: <T>(js: string) => Promise<T>;
  step: (n: number) => Promise<void>;
  damage: () => Promise<number>;
  errors: string[];
  page: Page;
}

async function enter(browser: Browser, url: string): Promise<World> {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = captureErrors(page);
  const d = <T,>(js: string): Promise<T> => debug<T>(page, js);
  await openGame(page, url, 'play=1&training=1&seed=17&debug=1&mute=1&quality=low');
  await waitForPlaying(page);
  await d(`(() => { __a.training.panel(false); __a.pause(); })()`);
  return { page, errors, d, step: (n) => d(`(async () => { await __a.step(${n - 1}, { render: false }); await __a.step(1); })()`), damage: async () => (await d<{ total: number }>(`__a.training.stats()`)).total };
}

const place = (mobs: string): string => `(() => { __a.training.reset(); __a.training.clear(); __a.teleport(0, 18); ${mobs}.forEach(([x, z]) => __a.training.spawn('sentinel', x, z)); __a.arts.face(Math.PI); })()`;

/** Press a key and, when it only aims, click where the dummies stand. */
async function press(w: World, code: string, x: number, z: number, hold = 0): Promise<void> {
  const at = await w.d<{ clientX: number; clientY: number }>(`__a.aim.project(${x}, 1, ${z})`);
  await w.page.mouse.move(at.clientX, at.clientY);
  await w.step(3);
  await w.page.keyboard.press(code);
  await w.step(3);
  if ((await w.d<{ aiming: unknown }>(`({ aiming: __a.aim.state().aiming })`)).aiming) {
    await w.page.mouse.down();
    if (hold > 0) await w.step(hold);
    await w.page.mouse.up();
  }
}

async function play(browser: Browser, url: string, style: Playstyle): Promise<void> {
  const w = await enter(browser, url);
  const lines: Array<[boolean, string]> = [];
  await w.d(`(() => { __a.training.playstyle('${style.id}'); __a.training.toggle('noCooldowns', false); __a.training.toggle('infiniteFocus', true); })()`);
  const bar = await w.d<(string | null)[]>(`__a.loadout.get()`);
  lines.push([style.skills.every((id, i) => bar[i] === id) && bar[6] === style.guard, `${style.name}: the bar is filled`]);
  const keyed = [...style.skills.map((id, i) => [KEYS[i], id] as const), [KEY.skill7, style.guard] as const, ...style.buffs.map((id, i) => [BUFFS[i], id] as const)];
  for (const [code, id] of keyed) {
    // Two reach no further than the blade in the hand.
    const near = id === 'crescendo' || id === 'stonebreaker' || id === 'hallow';
    // Homeward needs arrows behind them; they are shot before the place is made new.
    await w.d(place(near ? '[[0, 15.4]]' : '[[0, 13.6], [1.6, 13], [-1.6, 13]]'));
    await w.step(40);
    const before = await w.damage();
    await press(w, code, 0, 13.2, id === 'cannon' ? 70 : 0);
    let went = false;
    // Between the casts of a run (Sunfall ×3) there is only a blink of a rest.
    for (let k = 0; k < 10 && !went; k++) {
      went = (await w.d<number>(`__a.state().cooldowns['${id}'] ?? 0`)) > 0;
      await w.step(3);
    }
    // Three seconds: the slowest of them have landed.
    for (let k = 0; k < 5; k++) {
      await w.step(30);
      went ||= (await w.d<number>(`__a.state().cooldowns['${id}'] ?? 0`)) > 0;
    }
    const hurt = (await w.damage()) - before;
    const attack = SKILL_ROLE[id] === 'attack';
    // The column wanders on and would carry off the next skill's dummies.
    if (id === 'cyclone') await w.step(300);
    lines.push([went && (!attack || hurt > 0), `${style.name} · ${code.replace(/Key|Digit/, '')} ${id}: ${went ? 'goes off' : 'nothing happens'}${attack ? `, ${Math.round(hurt)} damage` : ''}`]);
  }
  await w.d(place('[[0, 6], [2, 5], [-2, 5]]'));
  await w.d(`__a.ultimate.fill()`);
  await w.step(30);
  const before = await w.damage();
  await press(w, 'KeyT', 0, 5);
  if (style.ultimate === 'cleave') {
    const a = await w.d<{ clientX: number; clientY: number }>(`__a.aim.project(-5, 1.2, 5)`);
    const b = await w.d<{ clientX: number; clientY: number }>(`__a.aim.project(5, 1.2, 5)`);
    await w.page.mouse.move(a.clientX, a.clientY);
    await w.page.mouse.down();
    await w.page.mouse.move(b.clientX, b.clientY, { steps: 10 });
    await w.page.mouse.up();
  }
  await w.step(340);
  const hurt = (await w.damage()) - before;
  const gauge = await w.d<number>(`__a.ultimate.state().resonance`);
  lines.push([gauge < 95 && (style.ultimate === 'sanctum' || hurt > 0), `${style.name} · T ${style.ultimate}: ${Math.round(hurt)} damage, gauge at ${gauge.toFixed(0)} %`]);
  lines.push([w.errors.length === 0, `${style.name}: no page errors${w.errors.length ? ` (${w.errors[0].slice(0, 160)})` : ''}`]);
  for (const [ok, text] of lines) check(ok, text);
  await w.page.close();
}

/** Damage in spell power of `after`, alone and set up by `first`. */
async function combo(browser: Browser, url: string, family: string, name: string, mobs: string, first: string, after: string, least: number): Promise<void> {
  const w = await enter(browser, url);
  await w.d(`__a.builds.wield('${family}')`);
  const run = async (setup: boolean): Promise<number> => {
    await w.d(`__a.setSeed(5)`);
    await w.d(place(mobs));
    await w.step(40);
    if (setup) await w.d(`(async () => { ${first}; })()`);
    await w.d(`(() => { __a.teleport(0, 18); __a.arts.face(Math.PI); })()`);
    await w.step(12);
    const before = await w.damage();
    await w.d(after);
    await w.step(150);
    const sp = await w.d<{ spellPower: number }>(`__a.builds.state()`);
    return ((await w.damage()) - before) / sp.spellPower;
  };
  const alone = await run(false);
  const set = await run(true);
  check(set > alone * least, `${name}: ${alone.toFixed(1)} alone, ${set.toFixed(1)} set up (×${(set / Math.max(0.01, alone)).toFixed(1)}, at least ×${least})`);
  check(w.errors.length === 0, `${name}: no page errors`);
  await w.page.close();
}

const cast = (id: string, z: number): string => `__a.cast('${id}', { target: { x: 0, z: ${z} } })`;
const wait = (n: number): string => `await __a.step(${n}, { render: false })`;

const preview = await startPreview(Number(process.env.STYLES_PORT ?? 4387));
const browser = await launchChromium(false);
try {
  const jobs: Array<() => Promise<void>> = PLAYSTYLES.filter((s) => only.length === 0 || only.includes(s.id)).map((s) => () => play(browser, preview.url, s));
  if (process.env.STYLES_COMBOS !== '0' && (only.length === 0 || only.includes('combos'))) {
    const near = '[[0, 13.4], [2.4, 12.6], [-2.4, 12.6]]';
    jobs.push(
      () => combo(browser, preview.url, 'greataxe', 'Sunrend, then Cinderquake', near, `${cast('sunrend', 8)}; ${wait(100)}`, cast('cinderquake', 12), 1.5),
      // Whoever carries the charge stands well outside the strike itself.
      () => combo(browser, preview.url, 'katana', 'Thunderstep, then Skyclap', '[[0, 13], [0, 11.5], [6, 4]]', `${cast('thunderstep', 8)}; ${wait(70)}`, `__a.cast('skyclap', { target: { x: 6, z: 4 } })`, 1.4),
      () => combo(browser, preview.url, 'spear', 'Icicle, then Stormlance', near, `${cast('icicle', 12)}; ${wait(70)}`, cast('stormlance', 12), 1.2),
      () => combo(browser, preview.url, 'spear', 'Icicle, then Skybolt', '[[0, 13], [3.9, 13], [-3.9, 13]]', `${cast('icicle', 12)}; ${wait(70)}`, cast('skybolt', 13), 1.2),
    );
  }
  // Three pages at a time.
  const next = async (): Promise<void> => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      try {
        await job();
      } catch (error) {
        check(false, String(error).slice(0, 300));
      }
    }
  };
  await Promise.all([next(), next(), next()]);
} finally {
  await closeBrowser(browser);
  await preview.stop();
}
console.log(failed ? `\n${failed} failed` : '\nall playstyles play');
process.exit(failed ? 1 : 0);
