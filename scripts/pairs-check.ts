/**
 * The Pairs tab of the Training Grounds (#176), with the real mouse and keys: any two weapons, their keys filled, ready-made pairs.
 *   npx tsx scripts/pairs-check.ts        (preview on 4171 or SMOKE_URL) → .shots/pairs/
 */
import { mkdirSync } from 'node:fs';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const url = process.env.SMOKE_URL ?? 'http://127.0.0.1:4171';
const OUT = '.shots/pairs';
mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (ok: boolean, what: string): void => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(6000);
const errors = captureErrors(page);
await openGame(page, url, 'play=1&training=1&seed=1&debug=1&mute=1&hero=seraphine&weapon=staff');
await waitForPlaying(page, { timeout: 60000 });
interface State { family: string; second: string | null; loadout: Array<string | null>; casting: string; hand: string }
const state = (): Promise<State> => debug<State>(page, '__a.builds.state()');
const pressed = (selector: string): Promise<string | null> => page.getAttribute(selector, 'aria-pressed');

await page.click('[data-tab="pairs"]');
await page.click('[data-first="katana"]');
await page.click('[data-beside="runehands"]');
await page.waitForTimeout(500);
let s = await state();
check(s.family === 'katana' && s.second === 'runehands', `two clicks: ${s.family} + ${s.second}`);
check(s.loadout.slice(0, 7).every(Boolean), `every skill key is filled (${s.loadout.join(', ')})`);
check((await page.locator('.tp-now li.is-lent').count()) >= 4, 'the list says which skills are the second weapon’s');
check((await pressed('[data-style="blade-palm"]')) === 'true', 'the ready-made pair is marked');
check(await page.isDisabled('[data-beside="katana"]'), 'a weapon cannot stand beside itself');
await page.screenshot({ path: `${OUT}/katana-runehands.jpg`, type: 'jpeg', quality: 88 });
const box = (await page.locator('#training-panel').boundingBox())!;
const over = await page.evaluate(() => [...document.querySelectorAll('#training-panel *')].filter((e) => (e as HTMLElement).offsetParent && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && e.clientWidth > 0).map((e) => `${e.className || e.tagName}`).slice(0, 5));
check(over.length === 0, `nothing runs out of its box ${over.join(', ')}`);
check(box.x + box.width <= 1440 && box.y + box.height <= 900, `the panel fits (${Math.round(box.width)}×${Math.round(box.height)})`);

// The filled key casts with the free hand.
await debug(page, "(async () => { __a.settings.set('controls.castMode', 'quick'); __a.training.toggle('noCooldowns', true); __a.training.spawn('sentinel', 0, 12); await __a.screenshotReady(2); })()");
await page.mouse.move(600, 450);
await page.keyboard.press('f');
await page.waitForTimeout(250);
s = await state();
check(s.casting === 'runehands' && s.hand === 'katana', `F casts the hands’ skill, the katana stays (${s.casting}, ${s.hand})`);
await page.waitForTimeout(1600);

for (const [id, first, second] of [['winter-dance', 'twinblades', 'runehands'], ['stone-oath', 'longsword', 'runehands'], ['silent-archer', 'bow', 'runehands'], ['dawn-knight', 'longsword', 'staff']]) {
  await page.click(`[data-style="${id}"]`);
  await page.waitForTimeout(250);
  s = await state();
  check(s.family === first && s.second === second && (await pressed(`[data-style="${id}"]`)) === 'true' && s.loadout.slice(0, 7).every(Boolean), `${id}: ${s.family} + ${s.second}`);
}
// Not a ready-made one.
await page.click('[data-first="greataxe"]');
await page.click('[data-beside="twinblades"]');
await page.waitForTimeout(250);
s = await state();
check(s.family === 'greataxe' && s.second === 'twinblades' && s.loadout.slice(0, 7).every(Boolean), `any other pair is filled too (${s.loadout.join(', ')})`);
await page.screenshot({ path: `${OUT}/greataxe-twinblades.jpg`, type: 'jpeg', quality: 88 });
await page.click('[data-beside=""]');
await page.waitForTimeout(250);
check((await state()).second === null, 'None puts the second weapon down');
// A playstyle is one weapon again, the longsword with its shield.
await page.click('[data-beside="wand"]');
await page.click('[data-tab="styles"]');
await page.click('[data-style="oath"]');
await page.waitForTimeout(250);
s = await state();
check(s.second === null && s.loadout.includes('tower'), `a playstyle puts the second weapon down (${s.second}, ${s.loadout.join(', ')})`);
await page.setViewportSize({ width: 1280, height: 720 });
await page.click('[data-tab="pairs"]');
await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/small.jpg`, type: 'jpeg', quality: 88 });
check(errors.length === 0, `no console errors ${errors.slice(0, 3).join(' | ')}`);
console.log(failed ? `PAIRS FAIL (${failed})` : 'PAIRS PASS');
await closeBrowser(browser);
process.exit(failed ? 1 : 0);
