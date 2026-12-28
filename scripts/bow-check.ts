/**
 * The bow (#218), Training Grounds, real keys and mouse, fixed steps: each skill does what it says and has its counter, arrows stand and come
 * home, thirty casts leave GPU resources flat and link no shader.
 *   npm run bow:check      BOW_PORT, SMOKE_URL, BOW_ONLY=longshot,fivefold,arrowfall,partingshot,homeward,tailwind,horizon,second,flat, BOW_SHOTS=1 → .shots/bow/
 */
import { KEY } from './lib/keys';
import { mkdirSync } from 'node:fs';
import { BOW } from '../src/combat/bow';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

interface Bow { standing: number; flying: number; wind: number; falls: number; great: number }
interface Foe { id: number; hp: number; pos: { x: number; y: number; z: number } }
const only = process.env.BOW_ONLY?.split(',');
const want = (name: string): boolean => !only || only.includes(name);
let failed = 0;
const check = (ok: boolean, what: string, detail: unknown = ''): void => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail === '' ? '' : ` (${detail})`}`);
};

const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.BOW_PORT ?? 4218));
const browser = await launchChromium();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  const run = <T,>(js: string): Promise<T> => debug<T>(page, js);
  const step = (n: number): Promise<unknown> => run(`__a.step(${n}, { render: false }).then(() => __a.step(1)).then(() => 0)`);
  const bow = (): Promise<Bow> => run<Bow>('__a.families.bow()');
  const damage = (): Promise<number> => run<number>('__a.training.stats().total');
  const foes = async (): Promise<Foe[]> => (await run<{ enemies: Foe[] }>('__a.state()')).enemies;
  const hero = (): Promise<{ x: number; y: number; z: number }> => run('__a.state().player.pos');
  await page.addInitScript(`{ window.__links = 0; const link = WebGL2RenderingContext.prototype.linkProgram; WebGL2RenderingContext.prototype.linkProgram = function (p) { if (!window.__quiet) window.__links++; if (!window.__quiet) (window.__late ??= []).push((gl => (gl.getAttachedShaders(p) ?? []).map((x) => (gl.getShaderSource(x) ?? '').match(/#define SHADER_NAME (.*)/)?.[1] ?? (gl.getShaderSource(x) ?? '').length))(this).join('+') + ' in ' + window.__part); return link.call(this, p); }; }`);
  await openGame(page, process.env.SMOKE_URL ?? preview!.url, 'play=1&training=1&seed=218&debug=1&mute=1&weapon=bow');
  await waitForPlaying(page, { timeout: 90_000 });
  await run(`(async () => { __a.settings.set('graphics.fpsCap', 0); __a.settings.set('controls.castMode', 'quick'); __a.training.panel(false); for (const t of ['noCooldowns', 'infiniteFocus', 'godMode', 'freezeDummies']) __a.training.toggle(t, true); __a.pause(); await __a.step(40); })()`);
  /** The hero at (0, 30) facing −z, dummies where they are wanted. */
  const place = async (mobs: Array<[number, number, string?]>): Promise<void> => {
    await run(`(async () => { window.__quiet = true; __a.training.clear(); __a.training.reset(); __a.elements.clear(); __a.vfx.clear(); __a.builds.wield('bow'); __a.loadout.reset(); __a.verbs.unlock(); __a.teleport(0, 30); __a.arts.face(Math.PI); __a.clearCamera(); await __a.step(600, { render: false }); __a.teleport(0, 30); __a.arts.face(Math.PI); ${mobs.map(([x, z, type]) => `__a.training.spawn('${type ?? 'sentinel'}', ${x}, ${z});`).join(' ')} await __a.step(20); __a.training.resetStats(); window.__quiet = false; })()`);
  };
  const at = async (x: number, z: number, y = 1.1): Promise<void> => {
    const p = await run<{ clientX: number; clientY: number }>(`__a.aim.project(${x}, ${y}, ${z})`);
    await page.mouse.move(p.clientX, p.clientY);
    await step(3);
  };
  const key = async (code: string, x = 0, z = 18, y = 1.1): Promise<void> => {
    await at(x, z, y);
    await page.keyboard.press(code);
  };
  const shot = async (name: string): Promise<void> => {
    if (process.env.BOW_SHOTS !== '1') return;
    mkdirSync('.shots/bow', { recursive: true });
    await page.screenshot({ path: `.shots/bow/check-${name}.jpg`, type: 'jpeg', quality: 85 });
  };
  const frames = (s: number): number => Math.round(s * 60);

  // The straw of a training dummy brings a shader of its own, and takes it along when the last one goes: only skills count (`__quiet`).
  const links0 = await run<number>('window.__links');
  if (want('longshot')) {
    await run("(window.__part = 'longshot', 0)");
    await place([[0, 26]]);
    await key('KeyQ', 0, 26);
    await step(frames(BOW.longshot.tell) - 6);
    check((await damage()) === 0, 'Longshot: nothing before the string is let go');
    await step(40);
    const near = await damage();
    await place([[0, 26], [0, 18], [0, 4]]);
    const before = await foes();
    await key('KeyQ', 0, 4);
    await step(80);
    const after = await foes();
    const lost = before.map((f) => f.hp - (after.find((g) => g.id === f.id)?.hp ?? 0));
    check(lost.every((hp) => hp > 0), 'it goes through everybody on the line', lost.map(Math.round).join(' '));
    check(lost[2] > lost[0] * 1.4 && near > 0, 'and hits harder the farther it flew', `${Math.round(lost[0])} at 4 m, ${Math.round(lost[2])} at 26 m`);
    await shot('longshot');
    // Its counter: a step aside while the string is drawn.
    await place([[0, 14]]);
    await key('KeyQ', 0, 14);
    await step(20);
    await run("(window.__quiet = true, __a.training.clear(), __a.training.spawn('sentinel', 4, 14))");
    await step(1);
    await run('(window.__quiet = false, 0)');
    await step(50);
    check((await damage()) === 0, 'whoever left the line in time is not hit');
  }

  if (want('fivefold')) {
    await run("(window.__part = 'fivefold', 0)");
    await place([[0, 26.5]]);
    await key('KeyE', 0, 26.5);
    await step(60);
    const one = await run<{ hits: number }>('__a.training.stats()');
    const s = await bow();
    check(one.hits >= 2 && one.hits <= BOW.fivefold.most, `Fivefold: up close at most ${BOW.fivefold.most} go into one body`, one.hits);
    check(s.standing === BOW.fivefold.arrows, 'all five stay standing', s.standing);
    await shot('fivefold');
  }

  if (want('arrowfall')) {
    await run("(window.__part = 'arrowfall', 0)");
    await place([[0, 16], [9, 16]]);
    const before = await foes();
    await key('KeyR', 0, 16, 0);
    await step(frames(BOW.arrowfall.tell + BOW.arrowfall.falls) - 6);
    check((await damage()) === 0, 'Arrowfall: there is time to leave the circle');
    await step(110);
    const after = await foes();
    const lost = before.map((f) => f.hp - (after.find((g) => g.id === f.id)?.hp ?? 0));
    check(lost[0] > 0 && lost[1] === 0, 'it rains on the circle and nowhere else', lost.map(Math.round).join(' '));
    check((await bow()).standing >= 15, 'the ground stays full of arrows', (await bow()).standing);
    await shot('arrowfall');
  }

  if (want('partingshot')) {
    await run("(window.__part = 'partingshot', 0)");
    await place([[0, 28.4, 'striker']]);
    await run("__a.training.toggle('freezeDummies', false)");
    const from = await hero();
    await key(KEY.skill4, 0, 28.4);
    await step(60);
    const to = await hero();
    check(to.z - from.z > 5 && Math.abs(to.x - from.x) < 1, 'Parting Shot: back out of reach', `${(to.z - from.z).toFixed(1)} m`);
    check((await damage()) > 0, 'and the arrow goes off where the hero stood', Math.round(await damage()));
    const [f] = await foes();
    check(f.pos.z < 28.2, 'whoever stood there is thrown back', `${(28.4 - f.pos.z).toFixed(1)} m`);
    await run("__a.training.toggle('freezeDummies', true)");
  }

  if (want('homeward')) {
    await run("(window.__part = 'homeward', 0)");
    await place([]);
    await key(KEY.skill5);
    await step(10);
    check((await run<number>('__a.state().cooldowns.homeward')) === 0 && (await run<unknown>('__a.blades.state().running')) === null, 'Homeward: with no arrow standing it costs nothing');
    await key('KeyE', 0, 14);
    await step(70);
    await run(`(async () => { window.__quiet = true; __a.training.spawn('sentinel', 0, 22); await __a.step(10); __a.training.resetStats(); window.__quiet = false; })()`);
    const { standing } = await bow();
    await key(KEY.skill5);
    await step(24);
    await shot('homeward');
    await step(60);
    const s = await bow();
    check(standing === 5 && s.standing === 0 && s.flying === 0, 'every arrow comes home', `${standing} → ${s.standing}`);
    check((await damage()) > 0, 'through whoever stands between', Math.round(await damage()));
    // Its counter: a wall on the way keeps them (the row of walls at z 35).
    await place([]);
    await key('KeyE', 0, 14);
    await step(70);
    await run('(async () => { __a.teleport(20, 39); await __a.step(20, { render: false }); })()');
    await key(KEY.skill5, 20, 45);
    await step(100);
    check((await bow()).standing > 0, 'a wall on the way keeps them', (await bow()).standing);
  }

  if (want('tailwind')) {
    await run("(window.__part = 'tailwind', 0)");
    await place([[0, 18]]);
    await key(KEY.buff1);
    await step(40);
    const on = await bow();
    check(on.wind > 6, 'Tailwind lasts', on.wind.toFixed(1));
    await run('__a.training.resetStats()');
    await run("__a.cast('bolt', { target: { x: 0, z: 18 } })");
    await step(60);
    const hits = (await run<{ hits: number }>('__a.training.stats()')).hits;
    check(hits === 2, 'every shot looses a second arrow', hits);
    await step(500);
    check((await bow()).wind === 0, 'and ends');
  }

  if (want('horizon')) {
    await run("(window.__part = 'horizon', 0)");
    await place([[0, 22], [1.5, 12], [9, 12]]);
    await run("(__a.training.toggle('noCooldowns', false), __a.ultimate.fill())");
    const before = await foes();
    await key('KeyT', 0, 12);
    await step(frames(BOW.horizon.tell) - 8);
    check((await damage()) === 0 && (await bow()).great >= 0, 'The Loosed Horizon: a long draw first');
    await step(110);
    const after = await foes();
    const lost = before.map((f) => f.hp - (after.find((g) => g.id === f.id)?.hp ?? 0));
    check(lost[0] > 0 && lost[1] > 0 && lost[2] === 0, 'it takes everybody on its way and nobody beside it', lost.map(Math.round).join(' '));
    check((await run<number>('__a.ultimate.state().resonance')) < 60, 'and empties the gauge');
    await run("__a.training.toggle('noCooldowns', true)");
    await shot('horizon');
  }

  if (want('second')) {
    await run("(window.__part = 'second', 0)");
    await place([[0, 12]]);
    await run("(async () => { __a.builds.wield('katana'); __a.builds.second('bow'); __a.loadout.set(4, 'longshot'); await __a.step(30); })()");
    await key(KEY.skill5, 0, 12);
    await step(20);
    const drawn = await run<{ casting: string }>('__a.builds.state()');
    await step(60);
    check(drawn.casting === 'bow' && (await damage()) > 0, 'as the second weapon it comes out, and the Longshot flies where it was aimed', `${drawn.casting}, ${Math.round(await damage())} damage`);
    await step(160);
    check((await run<{ casting: string }>('__a.builds.state()')).casting === 'katana', 'and the katana is back');
  }
  check((await run<number>('window.__links')) === links0, 'no first cast links a shader program', (await run<string[]>('(window.__late ?? [])')).slice(links0).join(', '));

  if (want('flat')) {
    await run("(window.__part = 'flat', 0)");
    await place([[0, 18]]);
    const volley = (n: number): Promise<unknown> =>
      run(`(async () => { const ids = ['longshot', 'fivefold', 'arrowfall', 'partingshot', 'homeward', 'tailwind']; for (let i = 0; i < ${n}; i++) { __a.teleport(0, 30); __a.arts.face(Math.PI); __a.cast(ids[i % 6], { target: { x: 0, z: 18 } }); await __a.step(70, { render: false }); await __a.step(1); } await __a.step(700, { render: false }); await __a.step(2); })()`);
    const gpu = (): Promise<Record<string, number>> => run('__a.vfx.stats()');
    await volley(12);
    const a = await gpu();
    await volley(30);
    const b = await gpu();
    const grown = ['geometries', 'textures', 'programs', 'materials', 'objects'].filter((k) => b[k] !== a[k]).map((k) => `${k} ${a[k]} → ${b[k]}`);
    check(grown.length === 0, 'thirty more casts leave GPU resources flat', grown.join(', '));
  }
  check(errors.length === 0, 'no console errors', errors.slice(0, 2).join(' | '));
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
console.log(failed ? `BOW FAIL (${failed})` : 'BOW PASS');
process.exit(failed ? 1 : 0);
