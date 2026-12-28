/**
 * The small things the owner asked for while playing (2026-12-26), each with the real key or mouse (production preview, Training Grounds):
 * L sheathes with a dummy near, M does nothing, a click on the ground walks there with a lock on, hovers tell the cooldown (the Ultimate
 * too), no 0.0 on a ready skill, HP and Focus as numbers, Reset clears the numbers, basic blows have two digits.
 * Usage: npx tsx scripts/small-check.ts   (SMOKE_URL: a preview that is up)
 */
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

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
  const step = (n: number): Promise<unknown> => d(`(async () => { await __a.step(${Math.max(1, n - 1)}, { render: false }); await __a.step(1); })()`);
  await openGame(page, process.env.SMOKE_URL ?? preview!.url, 'play=1&training=1&seed=17&debug=1&mute=1&hero=seraphine');
  await waitForPlaying(page);
  await d(`(async () => { __a.pause(); __a.training.panel(false); await __a.step(5); __a.settings.set('controls.castMode', 'click'); __a.training.playstyle('wind-ember'); await __a.step(5); __a.training.toggle('infiniteFocus', true); __a.training.toggle('noCooldowns', false); __a.training.reset(); __a.training.clear(); __a.teleport(0, 18); __a.training.spawn('sentinel', 0, 12); __a.arts.face(Math.PI); await __a.step(200, { render: false }); })()`);

  await d(`(async () => { __a.stance.force(null); await __a.step(2); })()`);
  const stance = (): Promise<string> => d('JSON.stringify(__a.stance.state())');
  await page.keyboard.press('KeyV');
  await step(20);
  const drawn = await stance();
  await page.keyboard.press('KeyL');
  await step(150);
  const away = await stance();
  check(/ready|drawing/.test(drawn) && /"rest"/.test(away), `L puts the weapon away with a dummy 6 m off (${drawn.slice(0, 60)} → ${away.slice(0, 60)})`);

  const muted = (): Promise<unknown> => d(`__a.settings.effects().audio?.muted ?? JSON.stringify(__a.settings.effects()).match(/"muted?":(true|false)/)?.[1] ?? null`);
  const before = await muted();
  await page.keyboard.press('KeyM');
  await step(4);
  check((await muted()) === before, 'M no longer mutes');

  // Walking by click is a setting since #228.
  await d("__a.settings.set('controls.clickToMove', true)");
  await d(`(async () => { const e = __a.state().enemies[0]; __a.verbs.lock(e.id); await __a.step(10); })()`);
  const from = await d<{ x: number; z: number }>('__a.state().player.pos');
  const p = await d<{ clientX: number; clientY: number }>(`__a.aim.project(${from.x + 4}, 0, ${from.z - 3})`);
  await page.mouse.move(p.clientX, p.clientY);
  await step(3);
  for (let i = 0; i < 2; i++) {
    await page.mouse.down();
    await step(2);
    await page.mouse.up();
    await step(3);
  }
  await step(70);
  const to = await d<{ x: number; z: number }>('__a.state().player.pos');
  check(Math.hypot(to.x - from.x, to.z - from.z) > 2, `a double click on the ground walks there with a lock on (${Math.hypot(to.x - from.x, to.z - from.z).toFixed(1)} m)`);
  await d('__a.verbs.unlock()');
  await d("__a.settings.set('controls.clickToMove', false)");

  // #228: left click attacks, whatever else is held; the mouse's back button holds the guard and the page stays.
  await d(`(async () => { __a.training.playstyle('plain'); __a.training.clear(); __a.teleport(0, 18); __a.training.spawn('sentinel', 2.2, 18); __a.arts.face(Math.PI); await __a.step(200, { render: false }); __a.training.resetStats(); })()`);
  const cdp = await page.context().newCDPSession(page);
  const foe = await d<{ clientX: number; clientY: number }>('__a.aim.project(2.2, 1.1, 18)');
  await page.mouse.move(foe.clientX, foe.clientY);
  await step(4);
  const hits = (): Promise<number> => d('__a.training.stats().hits');
  await page.mouse.down();
  await step(3);
  await page.mouse.up();
  await step(80);
  const plain = await hits();
  check(plain > 0, `a left click on an enemy at the side turns and strikes (${plain} hits)`);
  await page.mouse.down({ button: 'right' });
  await step(2);
  await page.mouse.down();
  await step(3);
  await page.mouse.up();
  await page.mouse.up({ button: 'right' });
  await step(80);
  check((await hits()) > plain, 'and while the right button turns the camera');
  const guard = (): Promise<unknown> => d('__a.guards.state().up');
  const side = (type: 'mousePressed' | 'mouseReleased'): Promise<unknown> => cdp.send('Input.dispatchMouseEvent', { type, button: 'back', buttons: type === 'mousePressed' ? 8 : 0, clickCount: 1, x: foe.clientX, y: foe.clientY });
  await side('mousePressed');
  await step(50);
  const up = await guard();
  await side('mouseReleased');
  await step(60);
  check(Boolean(up) && !(await guard()), `the side button holds the guard, and letting go drops it (${JSON.stringify(up)} → ${JSON.stringify(await guard())})`);
  await d("__a.training.toggle('noCooldowns', true)");
  await step(20);
  await page.keyboard.down('KeyF');
  await step(50);
  check(Boolean(await guard()), 'F guards too');
  await page.keyboard.up('KeyF');
  await d("__a.training.toggle('noCooldowns', false)");
  await d(`(async () => { __a.training.playstyle('wind-ember'); await __a.step(30); })()`);

  const tip = (): Promise<string> => page.evaluate(() => { const t = document.querySelector<HTMLElement>('.spell-tooltip'); return t && Number(getComputedStyle(t).opacity) > 0.5 ? t.innerText : ''; });
  await page.hover('#btn-ultimate');
  await page.waitForTimeout(400);
  const ultimate = await tip();
  check(ultimate.length > 20, `the Ultimate answers a hover ("${ultimate.replace(/\s+/g, ' ').slice(0, 50)}…")`);
  await d(`(async () => { __a.training.playstyle('thunder'); await __a.step(30); })()`);
  await page.hover('.spell-slot[data-spell="thunderstep"]', { timeout: 4000 });
  await page.waitForTimeout(400);
  const thunder = await tip();
  check(/\d+(\.\d+)? ?s/i.test(thunder) && /three times in a row/.test(thunder), `a skill's window has its cooldown, and the limit of three ("${thunder.replace(/\s+/g, ' ').slice(0, 60)}…")`);
  await page.mouse.move(640, 200);

  await d(`(async () => { __a.training.toggle('noCooldowns', true); await __a.step(2); __a.cast('sunrend', { target: { x: 0, z: 10 } }); for (let i = 0; i < 40; i++) await __a.step(4); })()`);
  const zeros = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.spell-slot')].filter((s) => /(^|\s)0\.0(\s|$)/.test(s.innerText)).length);
  check(zeros === 0, 'no slot is left with 0.0');

  const vitals = await page.evaluate(() => document.querySelector<HTMLElement>('#hud-vitals')?.innerText ?? '');
  check(/\d+\s*\/\s*\d+[\s\S]*\d+\s*\/\s*\d+/.test(vitals) && /Seraphine/i.test(vitals), `name, HP and Focus as numbers (${vitals.replace(/\s+/g, ' ').slice(0, 60)})`);

  await d(`(async () => { const p = __a.state().player.pos; __a.training.clear(); __a.training.spawn('sentinel', p.x, p.z - 2); __a.arts.face(Math.PI); await __a.step(200, { render: false }); __a.training.resetStats(); })()`);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('KeyV');
    await step(40);
  }
  const stats = await d<{ total: number; hits: number; biggest: { amount?: number } | number }>('__a.training.stats()');
  const mean = stats.total / Math.max(1, stats.hits);
  check(stats.hits >= 6 && mean >= 10 && mean < 100, `basic blows have two digits (${stats.hits} hits, ${mean.toFixed(0)} on average, biggest ${typeof stats.biggest === "object" ? Math.round(stats.biggest?.amount ?? 0) : stats.biggest})`);
  await d('__a.training.panel(true)');
  const reset = page.locator('.tp-reset');
  if (!(await reset.isVisible())) await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-tab]')].find((t) => /numbers/i.test(t.innerText))?.click());
  await page.waitForTimeout(400);
  await reset.click();
  await step(2);
  check((await d<number>('__a.training.stats().total')) === 0, 'Reset clears the numbers');
  check(errors.length === 0, `no console errors ${errors.slice(0, 2).join(' · ')}`);
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
process.exit(failed ? 1 : 0);
