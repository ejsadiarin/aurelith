/**
 * The Pairs tab of the Training Grounds (#176), with the real mouse and keys: any two weapons, their keys filled, ready-made pairs.
 *   npx tsx scripts/pairs-check.ts        (preview on 4171 or SMOKE_URL) → .shots/pairs/
 */
import { KEY } from './lib/keys';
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
/** #215: five skills and the guard. */
const full = (bar: State['loadout']): boolean => bar.slice(0, 5).every(Boolean) && bar[5] === null && Boolean(bar[6]);
const pressed = (selector: string): Promise<string | null> => page.getAttribute(selector, 'aria-pressed');

await page.click('[data-tab="pairs"]');
await page.click('[data-first="katana"]');
await page.click('[data-beside="runehands"]');
await page.waitForTimeout(500);
let s = await state();
check(s.family === 'katana' && s.second === 'runehands', `two clicks: ${s.family} + ${s.second}`);
check(full(s.loadout), `every skill key is filled (${s.loadout.join(', ')})`);
check((await page.locator('.tp-now .is-lent').count()) >= 1, 'the list says which skill is the second weapon’s');
check((await pressed('[data-style="blade-palm"]')) === 'true', 'the ready-made pair is marked');
check(await page.isDisabled('[data-beside="katana"]'), 'a weapon cannot stand beside itself');
for (const big of ['greataxe', 'spear', 'staff']) check((await page.locator(`[data-beside="${big}"]:not([disabled])`).count()) === 0, `${big} cannot be the second (#215)`);
await page.screenshot({ path: `${OUT}/katana-runehands.jpg`, type: 'jpeg', quality: 88 });
const box = (await page.locator('#training-panel').boundingBox())!;
const over = await page.evaluate(() => [...document.querySelectorAll('#training-panel *')].filter((e) => (e as HTMLElement).offsetParent && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && e.clientWidth > 0).map((e) => `${e.className || e.tagName}`).slice(0, 5));
check(over.length === 0, `nothing runs out of its box ${over.join(', ')}`);
check(box.x + box.width <= 1440 && box.y + box.height <= 900, `the panel fits (${Math.round(box.width)}×${Math.round(box.height)})`);

// The filled key casts with the free hand.
await debug(page, "(async () => { __a.settings.set('controls.castMode', 'quick'); __a.training.toggle('noCooldowns', true); __a.training.spawn('sentinel', 0, 12); await __a.screenshotReady(2); })()");
await page.mouse.move(600, 450);
await page.keyboard.press(KEY.skill5);
await page.waitForTimeout(250);
s = await state();
check(s.casting === 'runehands' && s.hand === 'katana', `Z casts the hands’ skill, the katana stays (${s.casting}, ${s.hand})`);
await page.waitForTimeout(1600);

for (const [id, first, second] of [['winter-dance', 'twinblades', 'runehands'], ['stone-oath', 'longsword', 'runehands'], ['silent-archer', 'bow', 'runehands'], ['dawn-knight', 'longsword', 'wand'], ['last-word', 'katana', 'bow'], ['three-swords', 'katana', 'twinblades']]) {
  await page.click(`[data-style="${id}"]`);
  await page.waitForTimeout(250);
  s = await state();
  check(s.family === first && s.second === second && (await pressed(`[data-style="${id}"]`)) === 'true' && full(s.loadout), `${id}: ${s.family} + ${s.second}`);
}
// Not a ready-made one.
await page.click('[data-first="greataxe"]');
await page.click('[data-beside="twinblades"]');
await page.waitForTimeout(250);
s = await state();
check(s.family === 'greataxe' && s.second === 'twinblades' && full(s.loadout), `any other pair is filled too (${s.loadout.join(', ')})`);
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
check(s.second === null && s.loadout.includes('shieldrush') && s.loadout.includes('parry'), `a playstyle puts the second weapon down (${s.second}, ${s.loadout.join(', ')})`);

// Click a key, take another skill for it: in the panel, then on the bar.
await page.click('[data-tab="pairs"]');
await page.click('[data-style="blade-palm"]');
await page.waitForTimeout(300);
const open = (): Promise<boolean> => page.isVisible('.skill-picker');
const logos = (selector: string): Promise<number> => page.locator(selector).count();
s = await state();
check((await logos('.tp-now i .picture')) === s.loadout.filter(Boolean).length + 1, 'every key in the list shows its weapon, the Ultimate too');
check((await logos('.hotbar-wrap .slot-lender')) === s.loadout.filter(Boolean).length + 1, 'and so does every key of the bar');
await page.click('[data-pick="0"]');
check(await open(), 'a click on Q in the list opens the popup');
const groups = await page.locator('.skill-picker h5').allTextContents();
check(groups.length === 2 && groups[0] === 'Katana' && /^Runehandsone key/.test(groups[1]), `skills by weapon (${groups.join(', ')})`);
check((await logos('.sp-art')) === (await logos('.sp-art i .picture')) && (await logos('.sp-art')) > 15, `${await logos('.sp-art')} skills, each with its weapon`);
check((await page.getAttribute('.sp-art[aria-pressed="true"]', 'data-art')) === s.loadout[0], 'the skill on the key is marked');
const fits = async (what: string): Promise<void> => {
  const b = (await page.locator('.skill-picker').boundingBox())!;
  const p = (await page.locator('#training-panel').boundingBox())!;
  const { width, height } = page.viewportSize()!;
  check(b.x >= 0 && b.y >= 0 && b.x + b.width <= width && b.y + b.height <= height && b.x + b.width <= p.x, `${what}: inside the screen, beside the panel`);
  const small = await page.evaluate(() => [...document.querySelectorAll('.skill-picker *, .tp-now *')].filter((e) => (e as HTMLElement).offsetParent && e.textContent && parseFloat(getComputedStyle(e).fontSize) < 11).length);
  check(small === 0, `${what}: no text under 11 px`);
};
await fits('from the panel');
await page.screenshot({ path: `${OUT}/picker-panel.jpg`, type: 'jpeg', quality: 88 });
await page.click('.skill-picker [data-jump="runehands"]');
await page.waitForTimeout(100);
const list = (await page.locator('.sp-list').boundingBox())!;
const head = (await page.locator('.skill-picker [data-group="runehands"]').boundingBox())!;
check(head.y >= list.y - 1 && head.y < list.y + list.height, 'the weapon’s picture jumps to its skills');
await page.screenshot({ path: `${OUT}/picker-second.jpg`, type: 'jpeg', quality: 88 });
const other = s.loadout[4]!;
await page.click(`.sp-art[data-art="${other}"]`);
await page.waitForTimeout(150);
let after = await state();
check(!(await open()) && after.loadout[0] === other && after.loadout[4] === s.loadout[0], `Q took ${after.loadout[0]}, Z got ${after.loadout[4]} for it`);
check((await page.locator('[data-pick="0"]').textContent())!.length > 1 && (await page.getAttribute('.spell-slot[data-slot="0"]', 'data-spell')) === other, 'the list and the bar both follow');
await page.click('.spell-slot[data-slot="1"]', { button: 'right' });
check(await open(), 'a right click on E on the bar opens it too');
await fits('from the bar');
await page.screenshot({ path: `${OUT}/picker-bar.jpg`, type: 'jpeg', quality: 88 });
await page.keyboard.press('Escape');
await page.waitForTimeout(150);
const sheet = (): Promise<boolean> => page.evaluate(() => document.querySelector('#panel-journal')!.classList.contains('is-visible') || document.querySelector('#panel-journal')!.classList.contains('open'));
check(!(await open()) && !(await sheet()), 'Esc closes it, and only it');
await page.click('.spell-slot[data-slot="1"]', { button: 'right' });
const spare = (await page.locator('.sp-art:not(:has(kbd)):not([aria-pressed="true"])').first().getAttribute('data-art'))!;
await page.click(`.sp-art[data-art="${spare}"]`);
await page.waitForTimeout(150);
after = await state();
check(after.loadout[1] === spare && (await page.locator('[data-pick="1"] .picture').count()) === 2, `E took ${spare}, the list in the panel follows`);
await page.click('.spell-slot[data-slot="7"]', { button: 'right' });
check((await page.textContent('.skill-picker header b')) === 'Buff', 'a buff key offers buffs');
await page.mouse.click(300, 400);
check(!(await open()), 'a click beside it closes it');
await page.click('[data-pick="ultimate"]');
const last = (await page.locator('.sp-art:not([aria-pressed="true"])').first().getAttribute('data-art'))!;
await page.click(`.sp-art[data-art="${last}"]`);
await page.waitForTimeout(150);
check((await debug<string>(page, '__a.ultimate.state().ultimate')) === last, `T took ${last}`);
await page.click('#btn-ultimate', { button: 'right' });
check(await open(), 'the Ultimate on the bar opens it too');
await page.keyboard.press('Escape');

await page.setViewportSize({ width: 1280, height: 720 });
await page.click('[data-tab="pairs"]');
await page.waitForTimeout(300);
await page.click('[data-pick="9"]');
await fits('1280×720');
await page.screenshot({ path: `${OUT}/small.jpg`, type: 'jpeg', quality: 88 });
await page.keyboard.press('Escape');

// A real journey: calm, a click swaps; in a fight it casts, as before.
await openGame(page, url, 'play=1&seed=1&debug=1&mute=1&hero=seraphine&weapon=staff');
await waitForPlaying(page, { timeout: 60000 });
await page.waitForTimeout(800);
const first = '.spell-slot[data-slot]:not(.locked):not(.is-empty)';
await page.click(first);
check(!(await open()), 'a left click never does');
await page.click(first, { button: 'right' });
check(await open(), 'a journey, no fight: a right click on the bar swaps');
await page.screenshot({ path: `${OUT}/journey.jpg`, type: 'jpeg', quality: 88 });
await page.keyboard.press('Escape');
const fought = await debug<boolean>(page, "(async () => { const p = __a.state().player.pos; const id = __a.spawnEnemy('golem', p.x, p.z + 2.2); __a.hollow.toughen(id, 5000); __a.hollow.hold(true); __a.arts.face(0); const hp = () => __a.hollow.list().find((h) => h.id === id)?.hp; const was = hp(); for (let i = 0; i < 4 && hp() === was; i++) { __a.cast('bolt', { target: { x: p.x, z: p.z + 2.2 } }); await new Promise((r) => setTimeout(r, 700)); } return hp() !== was; })()");
await page.click(first, { button: 'right' });
check(fought && !(await open()), `in a fight the keys stay as they are (hit landed: ${fought})`);
check(errors.length === 0, `no console errors ${errors.slice(0, 3).join(' | ')}`);
console.log(failed ? `PAIRS FAIL (${failed})` : 'PAIRS PASS');
await closeBrowser(browser);
process.exit(failed ? 1 : 0);
