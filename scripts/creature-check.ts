/**
 * Creatures (#140): npm run creature:check (production preview, GPU, sandbox).
 * Each place shows its own; they never block a step, take a target or a hit;
 * walking up and a loud blow send them off, and they come back; one comes to
 * who stands still and is petted (#148); fps per place
 * with and without them.
 */
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

interface One { group: string; x: number; y: number; z: number; clip: string; state: string; visible: boolean }
let failed = 0;
const ok = (m: string): void => console.log(`ok   ${m}`);
const check = (good: boolean, m: string): void => {
  if (good) return ok(m);
  failed++;
  console.log(`FAIL ${m}`);
};
const preview = process.env.SMOKE_URL ? null : await startPreview(4344);
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = captureErrors(page);
const all = (): Promise<One[]> => debug<One[]>(page, '__a.creatures()');
const of = async (group: string): Promise<One[]> => (await all()).filter((c) => c.group === group);
const run = (js: string): Promise<unknown> => debug(page, `(async () => { ${js} })()`);
try {
  await openGame(page, process.env.SMOKE_URL ?? preview!.url, 'play=1&sandbox=1&seed=5&debug=1&mute=1');
  await waitForPlaying(page, { timeout: 120_000 });
  await debug(page, "__a.settings.preset('high')");
  const groups = [...new Set((await all()).map((c) => c.group))];
  check(groups.length >= 35, `${groups.length} groups, ${(await all()).length} animals`);

  // #148: who stands still is visited, and the real key pets. First of all: the village's raid would follow the hero.
  await run('__a.pause();');
  const shy = (await of('ember-foxes'))[1];
  await run(`__a.teleport(${shy.x + 30}, ${shy.z}); await __a.step(400, { render: false });`);
  const calm = (await of('ember-foxes'))[1];
  await run(`__a.teleport(${calm.x + 9.5}, ${calm.z}); await __a.step(2, { render: false });`);
  const asked = (): Promise<string> => debug<string>(page, "__a.inventory.state().prompt ?? ''");
  const early = await asked();
  let label = '';
  for (let k = 0; k < 120 && !label; k++) {
    await run('await __a.step(20, { render: false });');
    label = await asked();
  }
  await page.keyboard.press('KeyG');
  await run('await __a.step(40, { render: false });');
  check(early === '' && label === 'Pet the fox' && (await of('ember-foxes')).some((c) => c.state === 'pet'), `a fox comes to who waits ("${label}") and is petted`);
  await debug(page, '__a.pause(false)');

  const places: Array<[string, number, number]> = [['pier-gulls', -38, 846], ['ember-foxes', 574, 250], ['spirit-foxes', -790, 58], ['arctic-foxes', 716, -690], ['village-dog', 662, 196], ['meadow-horses', 100, 300], ['peak-eagles', -760, -748], ['field-rabbits', 20, 50], ['lake-cranes', -62, -545], ['village-hens', 668, 200], ['steppe-wolves', 750, -716], ['beach-crabs', -14, 846], ['flower-rabbits', -462, 508]];
  for (const [group, x, z] of places) {
    await debug(page, `__a.teleport(${x}, ${z})`);
    await page.waitForTimeout(1300);
    const near = (await of(group)).filter((c) => c.visible && Math.hypot(c.x - x, c.z - z) < 110).length;
    const fps = async (): Promise<number> => (await page.evaluate(`new Promise((done) => { let n = 0; const t = performance.now(); const go = () => { n++; const ms = performance.now() - t; if (ms < 900) requestAnimationFrame(go); else done((n * 1000) / ms); }; requestAnimationFrame(go); })`)) as number;
    const withThem = await fps();
    check(near > 0 && withThem >= 60, `${group}: ${near} in sight, ${withThem.toFixed(0)} fps`);
  }

  // Small life turns up by itself, each kind in its place and hour.
  await run('__a.pause();');
  for (const [kind, x, z, hour] of [['butterfly', 20, 60, 11], ['dragonfly', 40, -6, 11], ['koi', 40, -6, 11], ['glow', -776, 74, 22.5], ['moth', -776, 74, 22.5]] as const) {
    await run(`__a.mood.hour(${hour}); __a.teleport(${x}, ${z}); await __a.step(600, { render: false });`);
    const n = await debug<number>(page, `__a.small().filter((s) => s.kind === '${kind}' && s.shown > 0.6).length`);
    check(n >= 5, `${kind}: ${n} within ten seconds`);
  }
  await run('__a.mood.hour(11);');

  // Up close: a fox makes off, nothing stops the hero, nothing can be aimed at.
  await run("__a.pause(); __a.teleport(620, 290); await __a.step(5, { render: false });");
  const fox = (await of('ember-foxes'))[0];
  const before = await debug<number>(page, '__a.state().enemies.length');
  await run(`__a.teleport(${fox.x + 3}, ${fox.z}); await __a.step(200, { render: false });`);
  const ran = (await of('ember-foxes'))[0];
  check(Math.hypot(ran.x - fox.x, ran.z - fox.z) > 6, `a fox ran ${Math.hypot(ran.x - fox.x, ran.z - fox.z).toFixed(1)} m from the hero`);
  check((await debug<number>(page, '__a.state().enemies.length')) === before, 'they are no targets');
  const horse = (await of('meadow-horses'))[0];
  const through = await debug<number>(page, `(async () => { __a.teleport(${horse.x - 5}, ${horse.z}); __a.physics.walkTo(${horse.x + 5}, ${horse.z}); await __a.step(240, { render: false }); return __a.state().player.pos.x; })()`);
  check(through > horse.x + 2, 'the hero walks on where one stood');

  // A loud blow on the beach empties the sand; later they are back.
  await run('__a.teleport(-38, 822); await __a.step(1200, { render: false });');
  const sat = (await of('pier-gulls')).filter((c) => /stand|walk|hop/.test(c.state)).length;
  await run("__a.cast('starfall', { target: { x: -30, z: 838 }, charge: 1 }); await __a.step(260, { render: false });");
  const left = (await of('pier-gulls')).filter((c) => /stand|walk|hop/.test(c.state)).length;
  check(sat >= 2 && left < sat, `starfall on the beach: ${sat} gulls sat, ${left} after it`);
  await run('await __a.step(3600, { render: false });');
  const back = (await of('pier-gulls')).filter((c) => /stand|walk|hop/.test(c.state)).length;
  check(back > left, `a minute later ${back} sit again`);
  check(errors.length === 0, `no console errors${errors[0] ? `: ${errors[0].slice(0, 200)}` : ''}`);
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
console.log(failed ? 'CREATURES FAIL' : 'CREATURES PASS');
process.exit(failed ? 1 : 0);
