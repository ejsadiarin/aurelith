/**
 * Runehands (production preview, Training Grounds, real keys and mouse, fixed steps): Lodestone slows, then draws in, is
 * sent off by its key, or taken by Elsewhere and set down anywhere; Recoil's wide fan; the ring of the reach red while a
 * skill rests; the bar: Dash answers a hover, nothing square round a slot.
 * Usage: npm run hands:check   (SMOKE_URL: a preview that is up; HANDS_SHOTS=0) → docs/shots/hands/
 */
import { SLOT_CODES } from './lib/keys';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

type Stone = { phase: string; x: number; y: number; z: number; t: number } | 'away' | null;
const OUT = 'docs/shots/hands';
let failed = 0;
const check = (ok: boolean, text: string): void => {
  if (!ok) failed++;
  console.log(`${ok ? '  ✓' : '  ✗ FAIL'} ${text}`);
};
const preview = process.env.SMOKE_URL ? null : await startPreview();
const browser = await launchChromium();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  const d = <T,>(js: string): Promise<T> => debug<T>(page, js);
  const step = (n: number): Promise<unknown> => d(n > 1 ? `(async () => { await __a.step(${n - 1}, { render: false }); await __a.step(1); })()` : '__a.step(1)');
  const stone = (): Promise<Stone> => d('__a.aim.stone()');
  const foes = (): Promise<{ x: number; z: number; hp: number }[]> => d(`__a.state().enemies.map((e) => ({ x: e.pos.x, z: e.pos.z, hp: e.hp }))`);
  const spread = async (x: number, z: number): Promise<number[]> => (await foes()).map((e) => Math.hypot(e.x - x, e.z - z));
  const shot = async (name: string): Promise<void> => {
    if (process.env.HANDS_SHOTS === '0') return;
    mkdirSync(OUT, { recursive: true });
    await sharp(await page.screenshot()).jpeg({ quality: 82 }).toFile(`${OUT}/${name}.jpg`);
  };
  const at = async (x: number, z: number, y = 1.02): Promise<void> => {
    const p = await d<{ clientX: number; clientY: number }>(`__a.aim.project(${x}, ${y}, ${z})`);
    await page.mouse.move(p.clientX, p.clientY);
    await step(3);
  };
  const click = async (): Promise<void> => {
    await page.mouse.down();
    await step(1);
    await page.mouse.up();
  };
  const place = async (mobs: number[][], kind = 'runner'): Promise<void> => {
    await d(`(async () => { __a.training.reset(); __a.training.clear(); __a.verbs.unlock(); __a.teleport(0, 18); ${JSON.stringify(mobs)}.forEach(([x, z]) => __a.training.spawn(${JSON.stringify(kind)}, x, z)); __a.arts.face(Math.PI); await __a.step(700, { render: false }); __a.training.resetStats(); await __a.step(2); })()`);
  };
  /** Q, then a click at (x, z): the stone hangs there. */
  const hang = async (x: number, z: number): Promise<void> => {
    await page.keyboard.press('KeyQ');
    await step(50);
    await at(x, z);
    await click();
    await step(16);
  };
  const cool = async (id: string): Promise<number> => (await d<{ cooldowns: Record<string, number> }>('__a.state()')).cooldowns[id];
  await openGame(page, preview?.url ?? process.env.SMOKE_URL!, 'play=1&training=1&seed=17&debug=1&mute=1&hero=seraphine');
  await waitForPlaying(page);
  await page.addStyleTag({ content: `#banner, .region-banner, .zone-title, #tutorial, .tutorial { display: none !important }` });
  await d(`(() => { __a.training.panel(false); __a.pause(); __a.settings.set('controls.castMode', 'click'); __a.training.playstyle('infinite'); __a.training.toggle('noCooldowns', false); __a.training.toggle('freezeDummies', true); __a.training.toggle('infiniteFocus', true); })()`);

  const ring = [[5, 9], [-4.6, 7], [0.5, 3.4], [2, 12]];
  await place(ring);
  await hang(0, 8);
  const s0 = await stone();
  check(s0 !== null && s0 !== 'away' && s0.phase === 'hang' && Math.hypot(s0.x, s0.z - 8) < 1, `it hangs where it was set (${JSON.stringify(s0)})`);
  const before = await spread(0, 8);
  await step(12);
  const soon = await spread(0, 8);
  const early = Math.max(...before.map((v, i) => v - soon[i]));
  check(early < 0.7, `nothing is snatched: ${early.toFixed(2)} m in the first moments`);
  await at(6, 8);
  await step(60);
  await shot('stone-pulls');
  const later = await spread(0, 8);
  check(later.every((v, i) => v < before[i] - 1), `then all are drawn in: ${before.map((v, i) => `${v.toFixed(1)}→${later[i].toFixed(1)}`).join(' ')}`);
  const s1 = await stone();
  check(s1 !== null && s1 !== 'away' && Math.hypot(s1.x, s1.z - 8) < 1, 'the cursor does not move it');
  await step(40);
  await page.keyboard.press('KeyQ');
  await step(40);
  await shot('stone-sent');
  const s2 = await stone();
  check(s2 !== null && s2 !== 'away' && s2.phase === 'fly' && s2.x > 3.5 && s2.x < 6.5, `Q again sends it off towards the cursor, slowly (${s2 && s2 !== 'away' ? s2.x.toFixed(1) : s2} m in 0.55 s)`);
  const along = await foes();
  await step(70);
  check((await stone()) === null, 'at the end of its way it shuts');
  const there = await foes();
  check(along.filter((e) => e.x > 1).length >= 3 && there.filter((e) => e.x > 9).length >= 3, `it takes them with it (x ${there.map((e) => e.x.toFixed(1)).join(' ')})`);
  check((await cool('lodestone')) > 5, 'and Lodestone rests');
  await page.keyboard.press('KeyQ');
  await step(20);
  await shot('ring-resting');
  await page.keyboard.press('KeyQ');

  // Left alone it shuts by itself.
  await place(ring);
  await hang(0, 8);
  await step(190);
  check((await stone()) === null && (await cool('lodestone')) > 5, 'left alone, it shuts after 3 s and rests');

  // Elsewhere with the cursor on the ball: its key alone takes it, in every cast mode, also while the hero runs.
  for (const mode of ['skillshot', 'quick', 'click']) {
    await d(`__a.settings.set('controls.castMode', 'click')`);
    await place(ring);
    await hang(-1, 8);
    await d(`__a.settings.set('controls.castMode', '${mode}')`);
    if (mode === 'quick') { await page.keyboard.down('KeyD'); await step(12); }
    const hung = (await stone()) as { x: number; y: number; z: number };
    await at(hung.x, hung.z, hung.y);
    const said = await page.evaluate(() => { const c = document.querySelector('.world-callout'); return `${c?.classList.contains('hidden') ? '' : c?.textContent} ${document.querySelector('.spell-slot[data-spell="elsewhere"]')?.classList.contains('is-away')}`; });
    await page.keyboard.press('KeyR');
    await step(14);
    if (mode === 'quick') await page.keyboard.up('KeyD');
    check(said === 'RElsewhere true' && (await stone()) === 'away', `${mode}: over the ball the key shows (${said}), and R takes the ball at once`);
  }
  await d(`__a.settings.set('controls.castMode', 'click')`);
  await place([...ring, [8, 13], [10, 10]]);
  await hang(-1, 8);
  const ball = (await stone()) as { x: number; y: number; z: number };
  await at(ball.x, ball.z, ball.y);
  await shot('elsewhere-on-stone');
  const hero = await d<{ x: number; z: number }>('(({ x, z }) => ({ x, z }))(__a.state().player.pos)');
  await page.keyboard.press('KeyR');
  await step(20);
  const stood = await d<{ x: number; z: number }>('(({ x, z }) => ({ x, z }))(__a.state().player.pos)');
  check((await stone()) === 'away', 'Elsewhere on the ball takes it away');
  check(Math.hypot(hero.x - stood.x, hero.z - stood.z) < 0.5, 'and the hero stays where they are');
  check((await d<{ left: number } | null>(`__a.aim.count('elsewhere')`))?.left === 1, 'one of Elsewhere’s two casts is spent');
  await shot('stone-away');
  await step(60);
  await page.keyboard.press('KeyQ');
  await step(40);
  await at(6.5, 10);
  const gap = await spread(6.5, 10);
  await click();
  await step(30);
  await shot('stone-back');
  await step(26);
  await shot('stone-bursts');
  const heap = await spread(6.5, 10);
  const near = gap.map((v, i) => [v, heap[i]]).filter(([v]) => v < 7);
  check((await stone()) === null && near.length >= 3 && near.every(([, v]) => v < 3), `set down, it pulls everyone together and bursts: ${near.map(([a, b]) => `${a.toFixed(1)}→${b.toFixed(1)}`).join(' ')}`);
  check((await cool('lodestone')) > 5, 'then it rests');

  // Lent to a katana: the stone hangs just the same.
  await d(`__a.training.pair('katana', 'runehands')`);
  await place(ring);
  const keyOf = (id: string): Promise<string> => d<(string | null)[]>('__a.builds.state().loadout').then((bar) => SLOT_CODES[bar.indexOf(id)]);
  const lentKey = await keyOf('lodestone');
  await at(0, 8);
  await page.keyboard.press(lentKey);
  await step(30);
  await click();
  await step(40);
  const hung = await stone();
  check(hung !== null && hung !== 'away' && hung.phase === 'hang', `lent to a katana (${lentKey}) it hangs as well`);

  // Taken away with Elsewhere's second cast, the cursor gone on.
  await d(`__a.training.playstyle('infinite')`);
  await place(ring);
  const [stoneKey, goKey] = [await keyOf('lodestone'), await keyOf('elsewhere')];
  await page.keyboard.press(goKey);
  await step(30);
  await at(3, 12);
  await click();
  await step(30);
  await page.keyboard.press(stoneKey);
  await step(30);
  const here = await d<{ x: number; z: number }>('(({ x, z }) => ({ x, z }))(__a.state().player.pos)');
  await at(here.x, here.z - 7);
  await click();
  await step(30);
  const lent = await stone();
  if (lent && lent !== 'away') await at(lent.x, lent.z, lent.y);
  await page.keyboard.press(goKey);
  await page.mouse.move(200, 500);
  await step(30);
  check((await stone()) === 'away', `${stoneKey}, ${goKey}: as the second of Elsewhere's two casts, and with the cursor gone on: still the ball`);
  await d(`__a.training.playstyle('infinite')`);

  // Recoil: far and wide.
  await place([[0, 2], [9, 8], [-9, 8], [0, 24]], 'sentinel');
  await page.keyboard.press('KeyE');
  await step(50);
  await at(0, 8);
  await shot('recoil-aim');
  const hp = await foes();
  await click();
  await step(24);
  await shot('recoil');
  await step(20);
  const hurt = (await foes()).map((e, i) => e.hp < hp[i].hp);
  check(hurt.join() === 'true,true,true,false', `Recoil reaches 16 m ahead and 42° to each side, not behind (${hurt})`);

  // The bar.
  const tip = async (selector: string): Promise<string> => {
    await page.hover(selector);
    await page.waitForTimeout(250);
    return page.evaluate(() => { const t = document.querySelector('.spell-tooltip'); return t?.classList.contains('is-visible') ? (t.querySelector('h4')?.textContent ?? '') : ''; });
  };
  check((await tip('#btn-dash')) === 'Dash', 'Dash answers a hover');
  await shot('dash-hover');
  const square: string[] = [];
  for (const selector of ['.basic-slot', '[data-slot="0"]', '[data-slot="7"]', '#btn-dash', '#btn-ultimate']) {
    await page.hover(selector);
    await page.evaluate((q) => { const e = document.querySelector<HTMLElement>(q)!; e.classList.add('has-mark'); e.focus(); }, selector);
    await page.keyboard.press('Shift');
    await page.waitForTimeout(350);
    const css = await page.evaluate((q) => { const c = getComputedStyle(document.querySelector(q)!); return `${c.boxShadow}|${c.borderTopWidth}|${c.outlineStyle}|${c.backgroundImage}`; }, selector);
    if (css !== 'none|0px|none|none') square.push(`${selector} ${css}`);
    await page.evaluate((q) => { const e = document.querySelector<HTMLElement>(q)!; e.classList.remove('has-mark'); e.blur(); }, selector);
  }
  check(square.length === 0, `nothing square round a slot ${square.join(' ')}`);
  check(errors.length === 0, `no console errors ${errors.slice(0, 2).join(' | ')}`);
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
process.exit(failed ? 1 : 0);
