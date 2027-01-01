/**
 * Armour bought and worn (#295), by the keys and buttons a player presses. Two players at once:
 * one without money, then with it, buys a suit at Borin's, sees it on, takes the helmet off, wears clothes over it, and finds it all again after
 * a reload; the other, on the Training Grounds, tries every suit on as Elian and as created heroes, and changes while it loads.
 * Usage: npm run armour:check   (SMOKE_URL: a server that is up; pictures in .shots/armour)
 */
import { mkdirSync } from 'node:fs';
import type { Page } from 'playwright';
import { SUIT_IDS, SUITS } from '../src/game/suits';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { smithy } from './lib/smithy';

let failed = 0;
const check = (ok: boolean, text: string): void => {
  if (!ok) failed++;
  console.log(`${ok ? '  ✓' : '  ✗ FAIL'} ${text}`);
};
const preview = process.env.SMOKE_URL ? null : await startPreview(4352);
const url = process.env.SMOKE_URL ?? preview!.url;
const browser = await launchChromium();
mkdirSync('.shots/armour', { recursive: true });
interface State { owned: string[]; worn: string | null; helmet: boolean; shown: boolean; drawn: string | null; size: [number, number] | null }
const state = (page: Page): Promise<State> => debug(page, '__a.armour.state()');
/** As tall and broad as a person: it was fitted to where they stood once, not to their body. */
const fits = async (page: Page, who: string): Promise<void> => {
  const size = (await state(page)).size;
  check(size !== null && size[0] > 1.4 && size[0] < 2.5 && size[1] < 2.2, `${who}: a person's size (${size?.map((n) => n.toFixed(2)).join(' × ')} m)`);
};
/** Until what is drawn is what was asked for. */
const drawn = async (page: Page, want: string | null): Promise<boolean> => {
  for (let i = 0; i < 80; i++) {
    if ((await state(page)).drawn === want) return true;
    await page.waitForTimeout(100);
  }
  return false;
};
const shot = (page: Page, name: string): Promise<unknown> => page.screenshot({ path: `.shots/armour/check-${name}.jpg`, type: 'jpeg', quality: 88 });
const press = (page: Page, what: string): Promise<void> => page.click(`#harness-list [data-harness="${what}"]`);

async function buyer(): Promise<string[]> {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const errors = captureErrors(page);
  const [id] = SUIT_IDS;
  await openGame(page, url, 'play=1&hero=seraphine&seed=5&debug=1&mute=1');
  await waitForPlaying(page, { timeout: 120_000 });
  await page.addStyleTag({ content: '#debug-hud, .perf-hud { display: none !important; }' });
  await debug(page, '__a.mood.hour(11)');
  const [x, y, z] = smithy(-3.4, 0.6, -0.75);
  await debug(page, `__a.teleport(${x}, ${z}, ${y})`);
  await page.waitForFunction(() => /weapons/.test(document.getElementById('interaction-second')?.textContent ?? ''), undefined, { timeout: 60_000 });
  check((await state(page)).owned.length === 0 && (await page.locator('#harness-list').isHidden()), 'nobody begins with armour');
  const button = page.locator(`#panel-shop [data-what="suit"][data-id="${id}"]`);
  await page.keyboard.press('KeyJ');
  await button.waitFor();
  check((await page.locator('#panel-shop [data-what="suit"]').count()) === SUIT_IDS.length, `he sells ${SUIT_IDS.length} suits`);
  check((await button.getAttribute('aria-disabled')) === 'true', 'too little sunpence: not for sale to them');
  await page.keyboard.press('Escape');
  await debug(page, `__a.armour.pence(${SUITS[id].price + 7})`);
  await page.waitForTimeout(400);
  await page.keyboard.press('KeyJ');
  await button.click();
  check(await drawn(page, 'suit'), 'bought, and worn at once');
  await fits(page, 'in Caldrath');
  check(/^\D*7\D*$/.test((await page.textContent('#shop-purse')) ?? ''), 'the price is paid');
  check((await button.getAttribute('aria-disabled')) === 'true', 'sold once');
  await shot(page, 'shop');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await page.keyboard.press('KeyI');
  await page.locator('#harness-list').waitFor();
  await page.locator('#harness-list').scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await shot(page, 'backpack');
  await press(page, 'helmet');
  check(await drawn(page, 'no helmet'), 'the helmet comes off');
  await press(page, 'over');
  check((await drawn(page, null)) && (await state(page)).worn === id, 'clothes over it: still worn, not seen');
  await press(page, 'over');
  await drawn(page, 'no helmet');
  await debug(page, '__a.save()');
  await page.goto('about:blank');
  await openGame(page, url, 'debug=1&mute=1');
  await page.locator('#btn-continue').click({ timeout: 90_000 });
  await waitForPlaying(page, { timeout: 90_000 });
  const again = await state(page);
  check((await drawn(page, 'no helmet')) && again.worn === id && !again.helmet, 'after a reload they stand in it as they left');
  return errors;
}

async function trier(): Promise<string[]> {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const errors = captureErrors(page);
  await openGame(page, url, 'play=1&training=1&hero=elian&seed=5&debug=1&mute=1');
  await waitForPlaying(page, { timeout: 120_000 });
  await debug(page, '__a.teleport(24, 20)');
  await page.keyboard.press('KeyI');
  await page.locator('#harness-list').waitFor();
  check((await page.locator('#harness-list .harness-suit').count()) === SUIT_IDS.length, 'on the Training Grounds every suit can be tried on');
  for (const id of SUIT_IDS) await press(page, id);
  const last = SUIT_IDS[SUIT_IDS.length - 1];
  check((await drawn(page, 'suit')) && (await state(page)).worn === last, 'changed their mind twice: the last one is worn');
  for (const gender of ['female', 'male']) {
    await debug(page, `__a.armour.own('${gender}')`);
    check((await drawn(page, 'suit')) && (await page.locator('#harness-list').isVisible()), `a created hero (${gender}) wears it and can choose`);
    await fits(page, gender);
  }
  await debug(page, '__a.armour.own(null)');
  check(await drawn(page, 'suit'), 'and Elian again');
  await press(page, last);
  check((await drawn(page, null)) && (await state(page)).worn === null, 'pressed again, it is taken off');
  return errors;
}

try {
  const errors = (await Promise.all([buyer(), trier()])).flat();
  check(errors.length === 0, `no console errors${errors.length ? `: ${errors.slice(0, 3).join(' | ').slice(0, 500)}` : ''}`);
} catch (error) {
  failed++;
  console.error(error);
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
console.log(failed ? `armour: ${failed} failed` : 'armour: all good');
process.exit(failed ? 1 : 0);
