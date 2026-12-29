/**
 * The market of Lastlight (#236): npm run market:check (production preview, GPU, real keys and clicks).
 * The stall opens the sheet; a relic is bought and sold back for less, a draught
 * costs its price, finds are traded and sold; what cannot be paid cannot be
 * clicked; a shell and a mooncap are picked up where they lie and are gone;
 * a Hollow leaves sunpence; the purse is in the save.
 * MARKET_SHOTS=dir also writes pictures.
 */
import { coastZ } from '../src/world/atlas';
import { SITES } from '../src/world/regions';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

interface Lying { key: string; id: string; x: number; z: number }
let failed = 0;
const check = (good: boolean, m: string): void => {
  if (!good) failed++;
  console.log(`${good ? 'ok  ' : 'FAIL'} ${m}`);
};
const preview = process.env.SMOKE_URL ? null : await startPreview(4352);
const url = process.env.SMOKE_URL ?? preview!.url;
const browser = await launchChromium();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errors = captureErrors(page);
const run = <T = unknown>(js: string): Promise<T> => debug<T>(page, `(async () => { ${js} })()`);
const steps = (n: number): Promise<unknown> => run(`await __a.step(${n}, { render: false });`);
const purse = (): Promise<number> => run<number>('return __a.inventory.market().purse.pence;');
const lying = (): Promise<Lying[]> => run<Lying[]>('return __a.inventory.market().finds;');
const have = (id: string): Promise<number> => run<number>(`return __a.inventory.state().entries.filter((e) => e.id === '${id}').reduce((n, e) => n + e.count, 0);`);
const prompt = (): Promise<string> => run<string>("return __a.inventory.state().prompt ?? '';");
const open = (): Promise<boolean> => page.evaluate(() => document.getElementById('panel-shop')!.classList.contains('is-visible'));
const shot = async (name: string): Promise<void> => {
  if (!process.env.MARKET_SHOTS) return;
  await run('await __a.step(2);');
  await page.waitForTimeout(450);
  // The numbers of `?debug=1` lie over the first list.
  await page.addStyleTag({ content: '#aurelith-perf { display: none !important; }' });
  await page.screenshot({ path: `${process.env.MARKET_SHOTS}/${name}.jpg`, type: 'jpeg', quality: 90 });
};
const price = (selector: string): Promise<number> => page.locator(selector).first().innerText().then((t) => Number(t.replace(/\D/g, '')));
/** Walk up to the first find of a kind near a place and pick it up. */
async function gather(id: string, places: Array<[number, number]>): Promise<void> {
  let one: Lying | undefined;
  for (const [x, z] of places) {
    await run(`__a.teleport(${x}, ${z}); await __a.step(20, { render: false });`);
    one = (await lying()).find((f) => f.id === id);
    if (one) break;
  }
  if (!one) return check(false, `no ${id} lies near ${JSON.stringify(places)}`);
  await run(`__a.teleport(${one.x + 0.9}, ${one.z + 0.9}); await __a.step(40, { render: false });`);
  await shot(`find-${id}`);
  const label = await prompt();
  const before = await have(id);
  await page.keyboard.press('KeyG');
  await steps(4);
  check(/^Pick up/.test(label) && (await have(id)) === before + 1 && !(await lying()).some((f) => f.key === one!.key), `${label || 'no prompt'}: in the backpack, gone from the ground (${(await lying()).length} more near)`);
}
try {
  await openGame(page, url, 'play=1&seed=5&debug=1&mute=1');
  await waitForPlaying(page, { timeout: 120_000 });
  await run('__a.pause(); __a.inventory.autoEquip(false);');
  check((await purse()) === 20, `a new journey starts with ${await purse()} sunpence`);
  let label = '';
  for (const bearing of [128, 150, 210, 232]) {
    const a = (bearing * Math.PI) / 180;
    await run(`__a.teleport(${-20 + Math.sin(a) * 17.2}, ${460 - Math.cos(a) * 17.2}); await __a.step(20, { render: false });`);
    label = await prompt();
    if (label !== 'Look at the wares') break;
  }
  check(label === 'Look at the wares', `every stall offers its wares ("${label}")`);
  await page.keyboard.press('KeyG');
  await steps(4);
  check(await open(), 'the market opens');
  const shut = page.locator('#panel-shop [data-what="trade"]').first();
  check((await shut.getAttribute('aria-disabled')) === 'true', 'no trade without the things for it');
  await shot('market-poor');
  await page.keyboard.press('Escape');
  // As after an afternoon outside.
  await run("__a.inventory.give('glass', 14); __a.inventory.give('shell', 8); __a.inventory.give('mooncap', 9);");
  await page.keyboard.press('KeyG');
  await steps(4);
  await shot('market');
  let was = await purse();
  await page.locator('#panel-shop [data-what="trade"][data-id="glass"]').click();
  check((await purse()) === was + 16 && (await have('glass')) === 9, `five Hollow Glass traded for 16 sunpence (${await purse()})`);
  await page.locator('#panel-shop [data-what="trade"][data-id="heirloom"]').click();
  check((await page.locator('#panel-shop [data-what="sell"][data-id^="trade-"]').count()) === 1 && (await have('shell')) === 2, 'the heirloom changes hands');
  check((await page.locator('#panel-shop [data-what="trade"][data-id="heirloom"]').getAttribute('aria-disabled')) === 'true', 'and only once');
  was = await purse();
  await page.locator('#panel-shop [data-what="sell"][data-id^="trade-"]').click();
  const paid = (await purse()) - was;
  check(paid > 0, `a relic is bought for ${paid}`);
  was = await purse();
  await page.locator('#panel-shop [data-what="stack"][data-id="draught"]').click();
  check((await purse()) === was - 12 && (await have('draught')) >= 1, `a draught for 12 (${await purse()} left)`);
  const relic = page.locator('#panel-shop [data-what="relic"]:not([aria-disabled="true"])').first();
  if (await relic.count()) {
    const id = await relic.getAttribute('data-id');
    const cost = await price(`#panel-shop [data-id="${id}"]`);
    was = await purse();
    await relic.click();
    const left = await purse();
    await page.locator(`#panel-shop [data-what="sell"][data-id="${id}"]`).click();
    check(left === was - cost && (await purse()) < was && (await purse()) > left, `a relic for ${cost}, sold back for ${(await purse()) - left}`);
    check((await page.locator(`#panel-shop [data-id="${id}"]`).count()) === 0, 'its place on the shelf stays empty');
  } else check(false, 'no relic could be paid');
  await page.locator('#panel-shop [data-what="gift"]').click();
  check((await have('fish')) === 3 && (await have('apple')) === 3, 'food for animals is still a gift');
  await shot('market-after');
  await page.keyboard.press('Escape');
  await steps(10);
  check(!(await open()), 'Escape closes it');

  await gather('shell', [-60, 40, 120, 200, 280].map((x): [number, number] => [x, coastZ(x) - 14]));
  const wood = SITES.whisperwood;
  await gather('mooncap', [[wood.x, wood.z], [wood.x + 40, wood.z], [wood.x, wood.z + 40], [wood.x - 40, wood.z]]);

  was = await purse();
  const left = await run<number>("__a.teleport(0, 40); await __a.step(20, { render: false }); const p = __a.state().player.pos; const id = __a.spawnEnemy('husk', p.x + 5, p.z); await __a.step(60, { render: false }); let hp = 0; for (let k = 0; k < 40; k++) { const e = __a.state().enemies.find((q) => q.id === id && q.hp > 0); hp = e?.hp ?? 0; if (!e) break; for (const art of ['starfall', 'bolt']) __a.cast(art, { target: { x: e.pos.x, z: e.pos.z }, charge: 1 }); await __a.step(45, { render: false }); } __a.save(); return hp;");
  check((await purse()) > was, `a fallen Hollow leaves ${(await purse()) - was} sunpence (${left} of its life left)`);
  const kept = await purse();
  const saved = await page.evaluate(() => (JSON.parse(localStorage.getItem('aurelith.save.v1') ?? '{}') as { purse?: { pence: number } }).purse?.pence);
  check(saved === kept, `the save knows the purse (${saved}, had ${kept})`);
  check(errors.length === 0, `no errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
console.log(failed ? `${failed} FAILED` : 'market: all good');
process.exit(failed ? 1 : 0);
