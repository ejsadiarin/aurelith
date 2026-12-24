/**
 * Taming (#148): npm run tame:check (production preview, GPU, sandbox, real keys).
 * Food from a stall in Emberwick; J feeds a cat, a fox and a wolf until they
 * are yours; they follow, find you again, go home and come when called; names
 * and orders in the backpack; all of it survives save, reload and Continue.
 * TAME_SHOTS=dir also writes pictures.
 */
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

interface Friend { name: string; kind: string; order: string; group: string; x: number; y: number; z: number; state: string; clip: string }
let failed = 0;
const check = (good: boolean, m: string): void => {
  if (!good) failed++;
  console.log(`${good ? 'ok  ' : 'FAIL'} ${m}`);
};
const preview = process.env.SMOKE_URL ? null : await startPreview(4346);
const url = process.env.SMOKE_URL ?? preview!.url;
const browser = await launchChromium();
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await context.newPage();
const errors = captureErrors(page);
const run = <T = unknown>(js: string): Promise<T> => debug<T>(page, `(async () => { ${js} })()`);
const mine = (): Promise<Friend[]> => debug<Friend[]>(page, '__a.companions.list()');
const shot = async (name: string): Promise<void> => {
  if (!process.env.TAME_SHOTS) return;
  await run('await __a.step(1);');
  await page.screenshot({ path: `${process.env.TAME_SHOTS}/${name}.jpg`, type: 'jpeg', quality: 90 });
};
const offer = (): Promise<string> => page.evaluate(() => {
  const e = document.getElementById('interaction-second')!;
  return e.classList.contains('hidden') || document.getElementById('interaction-prompt')!.classList.contains('hidden') ? '' : (e.children[1].textContent ?? '');
});
const gap = (f: Friend): Promise<number> => debug<number>(page, `(() => { const p = __a.state().player.pos; return Math.hypot(p.x - ${f.x}, p.z - ${f.z}); })()`);
/** Stand still by one of a group until it is at ease, then press J for each meal. */
async function win(group: string, meals: number): Promise<void> {
  await run(`const c = __a.creatures().find((q) => q.group === '${group}'); const d = ${/village/.test(group) ? 3.6 : 9}; const walls = ${/village/.test(group)} ? __a.village.props() : []; let best = 0, room = -1; for (let q = 0; q < 16; q++) { const a = q * Math.PI / 8; const r = Math.min(9, ...walls.map((e) => Math.hypot((e.x ?? e.pos?.x) - c.x - Math.sin(a) * d, (e.z ?? e.pos?.z) - c.z - Math.cos(a) * d))); if (r > room + 0.3) { room = r; best = a; } } __a.teleport(c.x + Math.sin(best) * d, c.z + Math.cos(best) * d); await __a.step(10, { render: false });`);
  const before = (await mine()).length;
  let given = 0;
  for (let k = 0; k < 170 && (await mine()).length === before; k++) {
    await run('await __a.step(24, { render: false });');
    if (!/^Give/.test(await offer())) continue;
    await page.keyboard.press('KeyJ');
    given++;
    await run('await __a.step(30, { render: false });');
    if (given === 1) await shot(`feed-${group}`);
    await run('await __a.step(250, { render: false });');
  }
  const now = await mine();
  check(now.length === before + 1 && given === meals, `${group}: won with ${given} of ${meals} meals${now.length ? `, called ${now[now.length - 1].name}, ${now[now.length - 1].order}` : ''}`);
}
try {
  await openGame(page, url, 'play=1&sandbox=1&seed=5&debug=1&mute=1');
  await waitForPlaying(page, { timeout: 120_000 });
  // The village's first visit brings a raid: beat it.
  await run("__a.pause(); __a.teleport(676, 196); await __a.step(20, { render: false }); for (let k = 0; k < 40; k++) { const r = __a.village.raid(); if (r.state !== 'active' || !r.raiders.length) break; const q = r.raiders[0]; __a.teleport(q.x + 5, q.z + 5); __a.cast('starfall', { target: { x: q.x, z: q.z }, charge: 1 }); await __a.step(70, { render: false }); }");
  await run('__a.teleport(670, 193.6); await __a.step(240, { render: false });');
  const stall = await run<string>("for (const [x, z] of [[664, 192.8], [673.6, 190.3], [673.2, 201], [666.6, 189.8], [664, 193]]) { __a.teleport(x, z); await __a.step(6, { render: false }); const p = __a.inventory.state().prompt ?? ''; if (/food/.test(p)) return p; } return '';");
  await page.keyboard.press('KeyG');
  await run('await __a.step(4, { render: false });');
  const food = await run<number[]>("return ['fish', 'meat', 'apple'].map((id) => __a.inventory.state().entries.filter((e) => e.id === id).reduce((n, e) => n + e.count, 0));");
  check(stall === 'Take food for animals' && food.join() === '3,3,3', `the stall gives food ("${stall}": ${food.join(', ')})`);
  await run('__a.companions.food(2);');

  await win('village-cats', 1);
  let [cat] = await mine();
  await run('const p = __a.state().player.pos; __a.physics.walkTo(p.x + 14, p.z + 6); await __a.step(420, { render: false });');
  [cat] = await mine();
  check((await gap(cat)) < 6, `${cat.name} walks along: ${(await gap(cat)).toFixed(1)} m behind (${cat.clip})`);
  await win('ember-foxes', 2);
  await win('steppe-wolves', 3);
  await run('await __a.step(500, { render: false });');
  for (const f of await mine()) check((await gap(f)) < 8, `${f.name} the ${f.kind} is beside you on the Steppe: ${(await gap(f)).toFixed(1)} m`);
  await shot('three');

  // Send the wolf home with the key, then call it from the backpack.
  await run("const w = __a.companions.list().find((c) => c.kind === 'wolf'); __a.teleport(w.x + 1.2, w.z); await __a.step(40, { render: false });");
  for (let k = 0; k < 20 && !/^Send/.test(await offer()); k++) await run('await __a.step(20, { render: false });');
  const text = await offer();
  await page.keyboard.press('KeyJ');
  await run('await __a.step(600, { render: false });');
  const sent = (await mine()).filter((f) => f.order === 'home');
  check(/^Send/.test(text) && sent.length === 1 && Math.hypot(sent[0].x - 670, sent[0].z - 195) < 40, `"${text}": ${sent[0]?.name} waits in Emberwick (${sent[0]?.x.toFixed(0)}, ${sent[0]?.z.toFixed(0)})`);
  const i = (await mine()).findIndex((f) => f.order === 'home');
  await run('__a.pause(false);');
  await page.keyboard.press('KeyB');
  const row = page.locator(`.companion[data-companion="${i}"]`);
  await row.locator('input').scrollIntoViewIfNeeded();
  await row.locator('input').fill('Moon');
  await row.locator('input').press('Tab');
  await page.waitForTimeout(400);
  if (process.env.TAME_SHOTS) await page.screenshot({ path: `${process.env.TAME_SHOTS}/backpack.jpg`, type: 'jpeg', quality: 90 });
  await row.locator('[data-order="follow"]').click();
  await page.keyboard.press('KeyB');
  await run('__a.pause(); await __a.step(400, { render: false });');
  const called = (await mine())[i];
  check(called.name === 'Moon' && called.order === 'follow' && (await gap(called)) < 8, `named and called in the backpack: ${called.name}, ${(await gap(called)).toFixed(1)} m away`);

  // Save, reload, Continue.
  const before = (await mine()).map((f) => `${f.name}:${f.order}`).join();
  await debug(page, '__a.save()');
  await openGame(page, url, 'debug=1&mute=1');
  await page.locator('#btn-continue').click({ timeout: 25_000 });
  await waitForPlaying(page, { timeout: 60_000 });
  await run('__a.pause(); await __a.step(500, { render: false });');
  const after = await mine();
  check(after.map((f) => `${f.name}:${f.order}`).join() === before, `after reload: ${before}`);
  for (const f of after) check((await gap(f)) < 9, `${f.name} is with you again`);
  const kinds = await run<number>("return __a.creatures().filter((c) => c.group === 'ember-foxes').length;");
  check(kinds === 3, 'no animal was doubled');
  await run('__a.companions.release(0);');
  check((await mine()).length === after.length - 1, 'one is set free');
  check(errors.length === 0, `no console errors${errors[0] ? `: ${errors[0].slice(0, 300)}` : ''}`);
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
console.log(failed ? 'TAME FAIL' : 'TAME PASS');
process.exit(failed ? 1 : 0);
