/**
 * The character creator (#155) with the real mouse and keys: from the title to a hero in the world, saved and reloaded.
 *   npx tsx scripts/creator-check.ts        (its own preview, or SMOKE_URL) → .shots/creator/
 */
import { mkdirSync } from 'node:fs';
import { captureErrors, closeBrowser, debug, launchChromium, startPreview, waitForPlaying } from './lib/harness';

const preview = process.env.SMOKE_URL ? null : await startPreview(4361);
const url = process.env.SMOKE_URL ?? preview!.url;
const OUT = '.shots/creator';
mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (ok: boolean, what: string): void => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
type State = { open: boolean; busy: boolean; look: Record<string, unknown>; own: { name: string; bust: string | null; look: Record<string, unknown> } | null; worn: string | null };
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(20_000);
page.on('dialog', (d) => void d.accept());
const errors = captureErrors(page);
const state = (): Promise<State> => debug(page, '__a.creator.state()') as Promise<State>;
const settled = async (): Promise<void> => {
  await page.waitForFunction("!document.querySelector('.creator.is-busy')", null, { timeout: 30_000 });
};
const pick = async (key: string, value: string): Promise<void> => {
  await page.click(`#creator [data-key="${key}"][data-value="${value}"]`);
  await settled();
};
const shot = async (name: string, wait = 900): Promise<void> => {
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 86 });
};
const toChoice = async (): Promise<void> => {
  await page.goto(`${url}/?debug=1&mute=1`);
  await page.waitForFunction("[...document.querySelectorAll('#btn-begin, #btn-new')].some((b) => b.offsetParent !== null)", null, { timeout: 60_000 });
};

await toChoice();
await page.click('#btn-begin');
await page.click('.hero-option[data-own]');
let t = Date.now();
await settled();
console.log(`     first hero on the stage after ${Date.now() - t} ms`);
check((await state()).look.outfit === null && (await page.getAttribute('[data-key="outfit"][data-value=""]', 'aria-pressed')) === 'true', 'nothing is worn at first');
await shot('1-open', 1500);
await pick('preset', 'male');
check((await state()).look.gender === 'male' && (await state()).look.outfit === null, 'the Elian preset: his body, no outfit');
await shot('2-elian');

// Every chip of both bodies, one after another.
let slowest = 0;
for (const gender of ['female', 'male']) {
  await pick('gender', gender);
  for (const key of ['race', 'skin', 'outfit', 'hair', 'hairColour', 'hairUnder', 'eyes', 'nose', 'mouth']) {
    const values = await page.$$eval(`#creator [data-key="${key}"]`, (all) => all.map((b) => (b as HTMLElement).dataset.value ?? ''));
    for (const value of values) {
      t = Date.now();
      await pick(key, value);
      slowest = Math.max(slowest, Date.now() - t);
      const now = (await state()).look[key];
      if (String(now ?? '') !== value) check(false, `${gender} ${key} ${value}: got ${String(now)}`);
    }
  }
}
check((await page.textContent('.creator-note')) === '', `every choice of both bodies can be had (slowest ${slowest} ms)`);

await pick('gender', 'female');
await pick('race', 'elf');
await pick('hair', 'pony');
await pick('hairUnder', '');
await page.locator('[data-free="hairColour"]').fill('#3f7f8c');
await settled();
check((await state()).look.hairColour === 0x3f7f8c, 'hair takes any colour');
await pick('skin', 'honey');
await pick('eyes', 'keen');
await shot('3-face', 1400);
await pick('outfit', 'traveller');
await shot('4-dressed', 1400);
const box = (await page.locator('#creator canvas').boundingBox())!;
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
await page.mouse.move(box.x + box.width / 2 + 260, box.y + box.height / 2, { steps: 6 });
await page.mouse.up();
await shot('5-turned');
const over = await page.evaluate(() => [...document.querySelectorAll('#creator *')].filter((e) => (e as HTMLElement).offsetParent && !e.matches('.creator-stage') && e.clientWidth > 0 && getComputedStyle(e).display !== 'inline' && e.scrollWidth > e.clientWidth + 1).map((e) => e.className || e.tagName).slice(0, 4));
check(over.length === 0, `nothing runs out of its box ${over.join(', ')}`);
const hidden = await page.$$eval('.creator-side', (all) => all.map((e) => e.scrollHeight - e.clientHeight));
check(hidden.every((h) => h <= 1), `all choices in view at 1440 × 900 (${hidden.join(', ')})`);
await page.fill('.creator-name input', 'Wren <b>');
await page.click('[data-do="done"]');
check(!(await state()).open, 'Done closes it');
await shot('6-choice');
check((await page.textContent('.hero-option[data-own] strong')) === 'Wren <b>' && (await page.getAttribute('.hero-option[data-own]', 'aria-pressed')) === 'true', 'the hero stands in the choice, by name');
await page.click('#class-begin');
await waitForPlaying(page, { timeout: 90_000 });
await page.waitForFunction('window.__aurelith.creator.state().worn !== null', null, { timeout: 30_000 });
check((await state()).worn === 'her-face-elf,her-hair-pony-elf,her-body-traveller', 'the hero walks into the world');
check((await page.textContent('#hud-name')) === 'Wren <b>' && (await page.locator('#hud-name b').count()) === 0, 'the HUD says their name, as text');
check(((await state()).own?.bust ?? '').startsWith('data:image/webp'), 'the portrait is theirs');
await debug(page, "(async () => { const h = __a.state().player.pos; __a.arts.face(0.3); __a.camera({ x: h.x + 1.1, y: h.y + 1.35, z: h.z + 3.1 }, { x: h.x, y: h.y + 0.95, z: h.z }); await __a.screenshotReady(6); })()");
await shot('7-world');
await debug(page, '__a.clearCamera()');
await page.keyboard.press('b');
await page.waitForSelector('#btn-change-look', { state: 'visible' });
await shot('8-backpack');
for (const [value, name] of [['', 'none'], ['fighter', 'fighter'], ['mage', 'mage'], ['traveller', 'traveller']]) {
  const before = (await state()).own?.bust;
  await page.click(`#own-outfits [data-outfit="${value}"]`);
  await page.waitForFunction(`window.__aurelith.creator.state().worn?.endsWith('body-${name}')`, null, { timeout: 30_000 });
  await page.waitForFunction((was) => (window as never as { __aurelith: { creator: { state(): { own: { bust: string } } } } }).__aurelith.creator.state().own.bust !== was, before, { timeout: 30_000 }).catch(() => undefined);
  check((await page.getAttribute(`#own-outfits [data-outfit="${value}"]`, 'aria-pressed')) === 'true' && (await state()).own?.bust !== before, `the backpack: ${name}, with a new portrait`);
}
await page.locator('#own-outfits').scrollIntoViewIfNeeded();
await shot('9-backpack-outfits');
await page.click('#btn-change-look');
await settled();
check((await page.inputValue('.creator-name input')) === 'Wren <b>', 'the creator opens again on this hero');
await pick('outfit', 'mage');
await page.click('[data-do="done"]');
await page.waitForFunction("window.__aurelith.creator.state().worn === 'her-face-elf,her-hair-pony-elf,her-body-mage'", null, { timeout: 30_000 });
check(true, 'new clothes in the middle of a journey');
await page.click('#btn-change-look');
await page.keyboard.press('Escape');
check(!(await state()).open && (await page.locator('#panel-gear').isVisible()), 'Esc closes the creator, not the backpack');
await page.keyboard.press('b');
await page.waitForTimeout(500);
await debug(page, '__a.save?.()');

// A new visit: the save brings them back.
await toChoice();
const note = await page.textContent('#title-save-note').catch(() => null);
const saved = await page.evaluate("JSON.parse(localStorage.getItem('aurelith.save.v1') || 'null')") as { own?: { name: string; look: { outfit: string } } } | null;
check(saved?.own?.name === 'Wren <b>' && saved.own.look.outfit === 'mage', `the save knows them ${note ? `(${note.trim()})` : ''}`);
await page.click('#btn-continue');
await waitForPlaying(page, { timeout: 90_000 });
await page.waitForFunction('window.__aurelith.creator.state().worn !== null', null, { timeout: 30_000 });
check((await state()).worn === 'her-face-elf,her-hair-pony-elf,her-body-mage' && (await page.textContent('#hud-name')) === 'Wren <b>', 'Continue: the same hero');

// The Training Grounds take them along; trying on Seraphine's clothes makes the hero Seraphine there, and only there.
await toChoice();
await page.click('#btn-training');
await waitForPlaying(page, { timeout: 90_000 });
await page.waitForFunction('window.__aurelith.creator.state().worn !== null', null, { timeout: 30_000 });
check((await state()).own?.name === 'Wren <b>', 'also in the Training Grounds');
await page.click('#training-panel [data-tab="outfits"]');
await page.click('#training-panel [data-hero="elian"]');
await page.waitForFunction('window.__aurelith.creator.state().worn === null', null, { timeout: 30_000 });
await page.waitForTimeout(1200);
check((await page.textContent('#hud-name')) === 'Elian', 'Elian from the Outfits tab is Elian');
await page.click('#training-panel [data-own]');
await page.waitForFunction('window.__aurelith.creator.state().worn !== null', null, { timeout: 30_000 });
check((await page.textContent('#hud-name')) === 'Wren <b>' && (await page.textContent('#training-panel [data-own]')) === 'Wren <b>', 'one click in the tab: the own hero again');
await page.click('#training-panel [data-outfit="fighter"]');
await page.waitForFunction("window.__aurelith.creator.state().worn?.endsWith('body-fighter')", null, { timeout: 30_000 });
check(true, 'their outfits are in the tab');
await page.waitForTimeout(1500);
await shot('10-training');
await page.click('#training-panel [data-create]');
await settled();
await pick('preset', 'male');
await shot('11-training-creator');
await page.fill('.creator-name input', '');
await page.click('[data-do="done"]');
await page.waitForFunction("window.__aurelith.creator.state().worn === 'him-face-round,him-hair-a-round,him-body-none'", null, { timeout: 30_000 });
check(!(await state()).open && (await page.textContent('#hud-name')) === 'Elian', 'the creator from the Grounds, and Done without an outfit is taken at once');
check(errors.length === 0, `no console errors ${errors[0]?.slice(0, 300) ?? ''}`);
await closeBrowser(browser);
await preview?.stop();
console.log(failed ? `${failed} failed` : 'CREATOR PASS');
process.exit(failed ? 1 : 0);
