/**
 * Borin's forge, played (#285): a roast is bought at the market; at the forge the hammer lands on the steel, talk and wares are both offered,
 * the roast is given, thanked for and gone from the bag, he remembers it in the save; in the evening he sits down, and from afar he is not there.
 * Usage: npm run smith:check   (SMOKE_URL: a server that is up · SMITH_SHOTS=1: pictures in .shots/smith)
 */
import { SAVE_VERSION } from '../src/game/Pilgrim';
import { mkdirSync } from 'node:fs';
import { kingdomPlan, KINGDOM } from '../src/world/kingdom/plan';
import { ROUND, SPOTS } from '../src/world/kingdom/smithWork';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { smithy } from './lib/smithy';

let failed = 0;
const check = (ok: boolean, text: string): void => {
  if (!ok) failed++;
  console.log(`${ok ? '  ✓' : '  ✗ FAIL'} ${text}`);
};
interface Smith { act: string; walks: boolean; heat: number; line: string | null; at: number[]; memory: { talks: number; gifts: Record<string, number>; bond: number; heard: string[] }; far: number; blows: number; gap: number }
const preview = process.env.SMOKE_URL ? null : await startPreview();
const browser = await launchChromium();
try {
  mkdirSync('.shots/smith', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = captureErrors(page);
  const d = <T,>(js: string): Promise<T> => debug<T>(page, js);
  const step = (n: number): Promise<unknown> => d(`(async () => { await __a.step(${Math.max(1, n - 1)}, { render: false }); await __a.step(1); })()`);
  const smith = (act?: string | null): Promise<Smith | null> => d(`__a.smith(${act === undefined ? '' : JSON.stringify(act)})`);
  const shot = async (name: string): Promise<void> => {
    if (process.env.SMITH_SHOTS) await page.screenshot({ path: `.shots/smith/check-${name}.jpg`, type: 'jpeg', quality: 88 });
  };
  const press = async (key: string, frames = 8): Promise<void> => {
    await page.keyboard.press(key);
    await step(frames);
  };
  const prompt = (): Promise<{ first: string; second: string }> => d(`(() => { const on = (id) => { const q = document.getElementById(id); return q && !q.classList.contains('hidden') && !q.closest('.hidden') ? q.textContent.replace(/\\s+/g, ' ').trim() : ''; }; return { first: on('interaction-text'), second: on('interaction-second') }; })()`);
  const said = (): Promise<{ open: boolean; text: string; choices: string[] }> => d(`(() => { const q = document.querySelector('#dialogue'); const on = !document.querySelector('.talk-choices').classList.contains('hidden');
    return { open: !q.classList.contains('hidden'), text: q.querySelector('.dialogue-text').textContent, choices: on ? [...document.querySelectorAll('.talk-choice span')].map((e) => e.textContent) : [] }; })()`);
  const listen = async (): Promise<string[]> => {
    for (let i = 0; i < 12 && (await said()).open && (await said()).choices.length === 0; i++) await press('KeyG', 30);
    return (await said()).choices;
  };
  const stand = async ([x, y, z]: readonly [number, number, number], yaw: number, frames = 30): Promise<void> => {
    await d(`(() => { __a.teleport(${x}, ${z}, ${y}); __a.view({ yaw: ${yaw}, pitch: 0.2 }); })()`);
    await step(frames);
  };

  await openGame(page, process.env.SMOKE_URL ?? preview!.url, 'play=1&sandbox=1&seed=5&debug=1&mute=1&quality=high');
  await waitForPlaying(page, { timeout: 90_000 });
  await d('__a.mood.hour(11)');

  // A roast from the stall over the way.
  const stall = kingdomPlan(() => KINGDOM.capital.level, 'built').city.find((s) => s.name === 'cd-stall-e')!;
  await d(`__a.teleport(${stall.x + Math.sin(stall.yaw) * 1.9}, ${stall.z + Math.cos(stall.yaw) * 1.9})`);
  await page.waitForFunction(() => (window as unknown as { __aurelith: { smith(): unknown } }).__aurelith.smith() !== null, undefined, { timeout: 60_000 });
  await d('__a.pause(true)');
  await step(30);
  await press('KeyG', 20);
  const roast = page.locator('#panel-shop button[data-id="roast"]');
  check((await roast.count()) === 1, 'the stall sells a roast to take along');
  await roast.click();
  await step(4);
  await press('Escape', 10);

  // Before his anvil.
  const front = smithy(-3.4, 0.6, -0.75);
  const yaw = Math.atan2(front[0] - smithy(SPOTS.anvil.x, 0, SPOTS.anvil.z)[0], front[2] - smithy(SPOTS.anvil.x, 0, SPOTS.anvil.z)[2]);
  await stand(front, yaw);
  await smith('strike');
  await smith(null);
  const before = (await smith())!;
  await step(Math.round(ROUND[0].seconds * 60) + 4);
  const after = (await smith())!;
  check(after.blows - before.blows === 9, `he strikes nine blows: ${after.blows - before.blows}`);
  check(after.gap < 0.13, `the hammer lands on the steel, ${(after.gap * 100).toFixed(1)} cm of its head's height from it`);
  const offer = await prompt();
  check(offer.first === 'Talk to Borin Emberhand' && /weapons/.test(offer.second), `offered: ${offer.first} | ${offer.second}`);
  await shot('prompt');
  await press('KeyJ', 20);
  check(await d<boolean>("!!document.querySelector('#panel-shop.open, #panel-shop:not(.hidden) .is-store')"), 'the other key opens his shelf');
  await shot('wares');
  await press('Escape', 20);

  await press('KeyG', 60);
  check((await said()).open, `he looks up: ${(await said()).text}`);
  let choices = await listen();
  check(choices.length === 4 && /brought you/.test(choices[0]), choices.join(' | '));
  await step(40);
  await shot('talk');
  await press('Digit1', 20);
  choices = await listen();
  check(choices.some((c) => /roast/i.test(c)), `what is in the bag for him: ${choices.join(' | ')}`);
  await press(`Digit${choices.findIndex((c) => /roast/i.test(c)) + 1}`, 20);
  check(/Meat/.test((await said()).text), `he takes it: ${(await said()).text}`);
  choices = await listen();
  check(!choices.some((c) => /brought you/.test(c)), `and it is not offered twice: ${choices.join(' | ')}`);
  await press('Digit1', 20);
  choices = await listen();
  await press(`Digit${choices.length}`, 20);
  for (let i = 0; i < 5 && (await said()).open; i++) await press('KeyG', 20);
  const { memory } = (await smith())!;
  check(memory.talks === 1 && memory.gifts.roast === 1 && memory.bond > 5 && memory.heard.length === 1, `he remembers: ${JSON.stringify(memory)}`);
  await d('__a.save(true)');
  const save = await d<{ version: number; friends?: { smith?: { gifts: Record<string, number> } }; bag: Array<{ id?: string }> }>("JSON.parse(localStorage.getItem('aurelith.save.v1'))");
  check(save.version === SAVE_VERSION && save.friends?.smith?.gifts.roast === 1 && !save.bag.some((e) => e.id === 'roast'), 'so does the save, and the roast is out of the bag');

  // A close friend's own gift: asked for today, handed over tomorrow, once.
  await d(`Object.assign(__a.smith().memory, { step: 4, bond: 80, talks: 20, given: -1 }) && Object.assign(__a.smith().memory.told, { why: 'guard', nick: 'Anvil' })`);
const numbers = (): Promise<string> => d('JSON.stringify([__a.builds.state().stats, JSON.parse(localStorage.getItem("aurelith.save.v1")).equipped])');
  await d('__a.save(true)');
  const plain = await numbers();
  const scene = async (pick: string): Promise<string> => {
    await stand(front, yaw);
    let told = '';
    await press('KeyG', 40);
    for (let i = 0; i < 14 && (await said()).open && (await said()).choices.length === 0; i++) {
      told += ` ${(await said()).text}`;
      await press('KeyG', 24);
    }
    told += ` ${(await said()).text}`;
    await shot(`blade-${pick}`);
    await press('Digit2', 20);
    await listen();
    await press(`Digit${(await said()).choices.length}`, 20);
    for (let i = 0; i < 5 && (await said()).open; i++) await press('KeyG', 20);
    return told;
  };
  check(/Come back tomorrow/.test(await scene('promise')), 'to a close friend he says: come back tomorrow');
  await d('(() => { const { told } = __a.smith().memory; told.bladeday = String(told.bladeday - 1); })()');
  await step(400);
  await page.waitForTimeout(1500);
  await step(4);
  if (process.env.SMITH_SHOTS) {
    const [e, l] = [smithy(-4.28, 2.1, -1.75), smithy(-4.42, 1.6, -2.15)];
    await d(`(async () => { __a.camera({x:${e[0]},y:${e[1]},z:${e[2]}},{x:${l[0]},y:${l[1]},z:${l[2]}}); await __a.step(3); })()`);
    await page.addStyleTag({ content: 'body.for-picture * { visibility: hidden !important; } body.for-picture #game-root canvas { visibility: visible !important; }' });
    await page.evaluate(() => document.body.classList.add('for-picture'));
    await shot('name-anvil');
    await page.evaluate(() => document.body.classList.remove('for-picture'));
    await d('__a.clearCamera()');
  }
  const told = await scene('handover');
  check(/your roast.*those who carry none.*Seraphine/.test(told), `he hands it over, and knows what was brought and said: ${told.trim().slice(0, 90)} …`);
  await d('__a.save(true)');
  const kept = await d<{ namedBlade?: boolean }>("JSON.parse(localStorage.getItem('aurelith.save.v1'))");
  check(kept.namedBlade === true && (await numbers()) === plain, 'it is in the save, worn, and no number has changed');
  await stand(front, yaw);
  await press('KeyG', 40);
  check(!/On the anvil/.test((await said()).text), `and he does not hand it over twice: ${(await said()).text}`);
  await press('Escape', 20);

  // Dusk.
  await d('__a.mood.hour(21)');
  for (let i = 0; i < 20; i++) {
    await step(60);
    const s = (await smith())!;
    if (s.act === 'rest' && !s.walks) break;
  }
  await step(90);
  const late = (await smith())!;
  check(late.act === 'rest' && !late.walks, 'in the evening he sits down on his keg');
  await shot('evening');

  await d('__a.mood.hour(11)');
  const away = smithy(0, 0.5, 75);
  await stand(away, 0, 10);
  const seen = await d<boolean>("(() => { return __a.smith().far > 60; })()");
  const blows = (await smith())!.blows;
  await step(240);
  check(seen && (await smith())!.blows === blows, 'from afar there is nothing of him, and he costs nothing');

  const real = errors.filter((e) => !String(e).includes('403'));
  check(real.length === 0, `no errors ${real.slice(0, 2).join(' ').slice(0, 900)}`);
} finally {
  await closeBrowser(browser);
  preview?.stop?.();
}
process.exit(failed ? 1 : 0);
