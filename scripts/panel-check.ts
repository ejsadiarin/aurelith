/**
 * #289, #290: the stats window with a real mouse: it can be moved and stays there, its events do what they say; and the wind scale
 * from the backpack lets a fresh journey fly.
 *   npx tsx scripts/panel-check.ts     SMOKE_URL=<server that is up>
 */
import { closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const given = process.env.SMOKE_URL;
const server = given ? null : await startPreview(Number(process.env.PANEL_PORT ?? 4218));
const url = given ?? (server as { url: string }).url;
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
let bad = 0;
const check = (ok: boolean, what: string): void => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'BAD'} ${what}`);
};
page.on('pageerror', (e) => check(false, `error: ${e.message}`));
const open = async (): Promise<void> => {
  await openGame(page, url, 'play=1&seed=5&debug=1&mute=1&quality=low&hero=seraphine');
  await waitForPlaying(page, { timeout: 90_000 });
};
interface Seen { rain: number; king: string | null; grave: number; far: number; doing: string | null; asleep: number; flying: boolean }
const seen = (): Promise<Seen> => debug(page, `(() => { const k = __a.king(), d = __a.dragon(), s = __a.state(); return { rain: __a.weather.state().amount ?? 0, king: k && k.place, grave: k ? k.grave : 0, far: k ? k.far : 999, doing: d && d.doing, asleep: d ? d.asleep : 0, flying: (s.player.flying ?? s.flying) === true }; })()`) as Promise<Seen>;
const until = async (what: string, test: (s: Seen) => boolean, seconds = 20): Promise<void> => {
  let last: Seen | null = null;
  for (let i = 0; i < seconds * 4; i++) {
    last = await seen();
    if (test(last)) return check(true, what);
    await page.waitForTimeout(250);
  }
  check(false, `${what}: ${JSON.stringify(last)}`);
};
const box = async (): Promise<{ x: number; y: number }> => (await page.locator('#aurelith-perf').boundingBox())!;
const press = (label: string): Promise<void> => page.locator('.perf-events button', { hasText: new RegExp(`^${label}$`) }).click();

await open();
const before = await box();
await page.mouse.move(before.x + 40, before.y + 18);
await page.mouse.down();
await page.mouse.move(before.x + 440, before.y + 68, { steps: 4 });
await page.mouse.up();
const after = await box();
check(Math.abs(after.x - before.x - 400) < 2 && Math.abs(after.y - before.y - 50) < 2, 'the window goes where it is pulled');
await page.click('#aurelith-perf .perf-head button');
await press('Noon');
await press('Downpour');
await until('a downpour', (s) => s.rain > 0.9);
await press('Dry');
await until('dry again', (s) => s.rain < 0.05);
await press('Is startled');
await until('the king turns grave before the hero', (s) => s.king === 'throne' && s.far < 15 && s.grave > 0.9);
await until('afterwards the dragon sleeps, its head down', (s) => s.grave < 0.1 && s.doing === 'rest' && s.asleep === 1, 30);
await press('In the city');
await until('the king walks in the city', (s) => s.king === 'city' && s.far < 15);

await page.keyboard.press('KeyO');
await page.waitForTimeout(600);
check(!(await seen()).flying, 'without the relic nobody flies on the first day');
await debug(page, "__a.inventory.equip('wind-scale')");
await page.keyboard.press('KeyO');
await until('with the wind scale on, O lifts off', (s) => s.flying, 4);
await open();
const again = await box();
check(Math.abs(again.x - after.x) < 2 && Math.abs(again.y - after.y) < 2, 'the window is where it was left');
await closeBrowser(browser);
await (server as { stop?: () => Promise<void> | void } | null)?.stop?.();
process.exit(bad ? 1 : 0);
