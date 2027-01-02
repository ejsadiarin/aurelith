/**
 * Talking back, played (#281): in Lastlight, on Caldrath's market and before the king one asks with the numbers, the arrows and the
 * mouse and is answered; no number reaches a skill meanwhile; a grave word waits until he has turned; he remembers the talk;
 * Escape and a step end it.
 * Usage: npm run talk:check   (SMOKE_URL: a server that is up · TALK_SHOTS=1: pictures in .shots/talk)
 */
import { mkdirSync } from 'node:fs';
import { THRONE_UP } from '../src/world/kingdom/hall';
import { KINGDOM, onAxis } from '../src/world/kingdom/plan';
import { FOLK, TOWN } from '../src/world/town';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

let failed = 0;
const check = (ok: boolean, text: string): void => {
  if (!ok) failed++;
  console.log(`${ok ? '  ✓' : '  ✗ FAIL'} ${text}`);
};
const preview = process.env.SMOKE_URL ? null : await startPreview();
const url = process.env.SMOKE_URL ?? preview!.url;
const browser = await launchChromium();
interface Said { open: boolean; name: string; text: string; hushed: boolean; choices: string[]; at: number }
try {
  mkdirSync('.shots/talk', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = captureErrors(page);
  const d = <T,>(js: string): Promise<T> => debug<T>(page, js);
  const step = (n: number): Promise<unknown> => d(`(async () => { await __a.step(${Math.max(1, n - 1)}, { render: false }); await __a.step(1); })()`);
  const said = (): Promise<Said> => d(`(() => { const q = document.querySelector('#dialogue'); const rows = [...document.querySelectorAll('.talk-choice')]; const on = !document.querySelector('.talk-choices').classList.contains('hidden');
    return { open: !q.classList.contains('hidden'), name: q.querySelector('.dialogue-name').textContent, text: q.querySelector('.dialogue-text').textContent, hushed: q.classList.contains('is-hushed'), choices: on ? rows.map((r) => r.querySelector('span').textContent) : [], at: rows.findIndex((r) => r.classList.contains('is-at')) }; })()`);
  const shot = async (name: string): Promise<void> => {
    if (!process.env.TALK_SHOTS) return;
    await page.waitForTimeout(700);
    await page.screenshot({ path: `.shots/talk/${name}.jpg`, type: 'jpeg', quality: 88 });
  };
  const press = async (key: string, frames = 6): Promise<void> => {
    await page.keyboard.press(key);
    await step(frames);
  };
  /** On to where one can answer. */
  const listen = async (): Promise<Said> => {
    let s = await said();
    for (let i = 0; i < 40 && s.open && s.choices.length === 0; i++) {
      await (s.hushed ? step(20) : press('KeyG', 30));
      s = await said();
    }
    return s;
  };
  const prompt = (): Promise<string> => d("(() => { const q = document.querySelector('#interaction-prompt'); return q.classList.contains('hidden') ? '' : document.querySelector('#interaction-text').textContent; })()");
  const casting = (): Promise<string> => d('JSON.stringify([__a.state().player.mana, __a.state().action ?? null])');

  await openGame(page, url, 'play=1&sandbox=1&seed=5&debug=1&mute=1&quality=high');
  await waitForPlaying(page, { timeout: 90_000 });
  await d('__a.pause(true)');

  // Lastlight: round the circle until somebody can be spoken to.
  let met = '';
  for (let i = 0; i < 48 && !FOLK.some((f) => met.endsWith(f.name)); i++) {
    const [a, r] = [(i / 24) * Math.PI * 2, i < 24 ? 11 : 17];
    await d(`__a.teleport(${TOWN.x + Math.sin(a) * r}, ${TOWN.z + Math.cos(a) * r})`);
    await step(12);
    met = await prompt();
  }
  if (FOLK.some((f) => met.endsWith(f.name))) {
    await press('KeyG', 60);
    const s = await listen();
    check(s.choices.length === 4, `${s.name} in Lastlight: ${s.choices.join(' | ')}`);
    await shot('lastlight');
    await press('Escape', 40);
    check(!(await said()).open, 'Escape ends it');
  } else check(false, 'nobody met in Lastlight');

  // The market: numbers, arrows, the mouse.
  const [mx, mz] = onAxis(330);
  await d(`(() => { __a.mood.hour(11); __a.teleport(${mx}, ${mz}); })()`);
  await d('__a.pause(false)');
  await page.waitForFunction(() => ((window as unknown as { __aurelith: { citizens(): { dressing: Record<string, number> } | null } }).__aurelith.citizens()?.dressing.woman2 ?? 0) > 0, undefined, { timeout: 40_000 });
  await page.waitForFunction(() => (window as unknown as { __aurelith: { king(): unknown } }).__aurelith.king() !== null, undefined, { timeout: 40_000 });
  await d('__a.pause(true)');
  await step(12);
  const near = await d<Array<{ x: number; z: number; yaw: number; moving: boolean }>>('__a.citizens().near');
  let offered = '';
  for (const p of near.filter((q) => !q.moving)) {
    await d(`(() => { __a.teleport(${p.x + Math.sin(p.yaw) * 1.7}, ${p.z + Math.cos(p.yaw) * 1.7}); __a.view({ yaw: ${p.yaw}, pitch: 0.2 }); })()`);
    await step(20);
    offered = await prompt();
    if (offered.startsWith('Talk')) break;
  }
  await press('KeyG', 60);
  let s = await listen();
  check(offered.startsWith('Talk') && s.choices.length === 4, `on the market ${s.name}: ${s.choices.join(' | ')}`);
  await shot('citizen');
  const calm = await casting();
  const first = s.choices[0];
  await press('Digit5', 20);
  check((await said()).text === s.text && (await casting()) === calm, 'a number with no answer on it does nothing, least of all a skill');
  await press('Digit1', 20);
  s = await said();
  check(s.open && !s.choices.includes(first) && (await casting()) === calm, `1 asks "${first}" and is answered: ${s.text}`);
  s = await listen();
  await press('ArrowDown');
  check((await said()).at === 1 && (await said()).open, 'the arrow goes down the list and does not walk off');
  const second = (await said()).choices[1];
  await press('Enter', 20);
  s = await said();
  check(s.open && !s.choices.includes(second), `Enter takes it: ${s.text}`);
  s = await listen();
  await page.locator('.talk-choice').last().click();
  await step(20);
  s = await said();
  check(s.open && s.choices.length === 0, `the mouse says goodbye: ${s.text}`);
  await press('KeyG', 40);
  check(!(await said()).open, 'and after it they part');

  // The king.
  const [cx, cz] = onAxis(0);
  const [ax, az] = onAxis(1).map((v, i) => v - [cx, cz][i]);
  await d("__a.king({ place: 'throne' })");
  await d(`(() => { __a.teleport(${cx + ax * 2.6}, ${cz + az * 2.6}, ${KINGDOM.capital.hillLevel + 1.4 + THRONE_UP}); __a.view({ yaw: ${Math.atan2(-ax, -az)}, pitch: 0.2 }); })()`);
  await step(40);
  offered = await prompt();
  await press('KeyG', 80);
  s = await said();
  check(s.name === 'Darius Dragonheart', `before the throne: ${offered}, ${s.text}`);
  let waited = 0;
  for (let i = 0; i < 12 && (await said()).choices.length === 0; i++) {
    await press('KeyG', 4);
    let n = 0;
    while ((await said()).hushed && n < 60) {
      n++;
      await step(6);
    }
    if (n > 0) {
      waited = Math.max(waited, n * 6 + 4);
      await step(40);
      if (waited === n * 6 + 4) await shot('king-grave');
    }
    await step(30);
  }
  check(waited > 110 && waited < 200, `his grave word waits until he has turned (${(waited / 60).toFixed(1)} s)`);
  s = await said();
  check(s.choices.length === 4, `what one can say to him: ${s.choices.join(' | ')}`);
  await step(120);
  await shot('king-choices');
  await press('Digit1', 40);
  await listen();
  await press('Digit4', 20);
  await shot('king-bye');
  for (let i = 0; i < 4 && (await said()).open; i++) await press('KeyG', 20);
  const after = await d<{ talks: number }>('__a.king()');
  check(after.talks === 1, 'he counts the talk (the save itself: tests/king.test.ts)');

  // A step ends a talk.
  await step(30);
  await press('KeyG', 60);
  check((await said()).open, 'one can speak to him again');
  await page.keyboard.down('KeyS');
  await step(20);
  await page.keyboard.up('KeyS');
  check(!(await said()).open, 'a step ends the talk');

  const real = errors.filter((e) => !String(e).includes('403'));
  check(real.length === 0, `no errors ${real.slice(0, 2).join(' ').slice(0, 900)}`);
} finally {
  await closeBrowser(browser);
  preview?.stop?.();
}
process.exit(failed ? 1 : 0);
