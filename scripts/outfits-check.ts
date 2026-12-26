/**
 * The Outfits tab of the Training Grounds, with the real mouse: both heroes, every outfit, ready-made colours and one's own.
 *   npx tsx scripts/outfits-check.ts        (preview on 4171 or SMOKE_URL) → .shots/outfits/
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const url = process.env.SMOKE_URL ?? 'http://127.0.0.1:4171';
const OUT = '.shots/outfits';
mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (ok: boolean, what: string): void => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(8000);
const errors = captureErrors(page);
const enter = async (): Promise<void> => {
  await openGame(page, url, 'play=1&training=1&seed=1&debug=1&mute=1&hero=seraphine&weapon=runehands');
  await waitForPlaying(page, { timeout: 60000 });
};
await enter();
const settled = async (): Promise<void> => {
  await page.waitForFunction("document.querySelector('[data-page=\"outfits\"]').getAttribute('aria-busy') !== 'true'", null, { timeout: 20000 });
  await page.waitForTimeout(400);
};
const pressed = (selector: string): Promise<string | null> => page.getAttribute(`#training-panel ${selector}`, 'aria-pressed');
const click = async (selector: string): Promise<void> => {
  await page.click(`#training-panel ${selector}`);
  await settled();
};
const pick = async (part: number, colour: string): Promise<void> => {
  await page.locator(`#training-panel [data-paint="${part}"]`).fill(colour);
  await page.waitForTimeout(250);
};
/** The mean colour of the hero's clothes in the middle of the picture. */
const shoot = async (name: string): Promise<void> => {
  await debug(page, "(async () => { __a.stance.force('rest', true); __a.arts.face(0); const h = __a.state().player.pos; __a.camera({ x: h.x + 0.9, y: h.y + 1.25, z: h.z + 2.9 }, { x: h.x + 0.35, y: h.y + 0.92, z: h.z }); await __a.screenshotReady(4); })()");
  await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 90 });
};
const share = async (name: string, is: (r: number, g: number, b: number) => boolean): Promise<number> => {
  const { data, info } = await sharp(`${OUT}/${name}.jpg`).extract({ left: 420, top: 150, width: 420, height: 600 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let n = 0;
  for (let i = 0; i < data.length; i += 3) if (is(data[i], data[i + 1], data[i + 2])) n++;
  return n / (info.width * info.height);
};
const red = (r: number, g: number, b: number): boolean => r > 90 && r > g * 1.8 && r > b * 1.8;
const teal = (r: number, g: number, b: number): boolean => b > 90 && g > r * 1.4 && b > r * 1.6 && b < g * 1.9;
const violet = (r: number, g: number, b: number): boolean => b > 90 && b > g * 1.5 && r > g * 1.1;

await page.click('#training-panel [data-tab="outfits"]');
check((await pressed('[data-hero="seraphine"]')) === 'true' && (await pressed('[data-attire="traveller"]')) === 'true' && (await pressed('[data-dye="mage"]')) === 'true', 'the tab says what she wears');
await shoot('traveller');
await page.waitForTimeout(4500);
await shoot('traveller');
await pick(0, '#c81e1e');
await shoot('traveller-red');
const [before, after] = [await share('traveller', red), await share('traveller-red', red)];
check(after > before + 0.02, `her coat takes a colour of its own (${(before * 100).toFixed(1)} → ${(after * 100).toFixed(1)} % red)`);
check((await pressed('[data-dye="mage"]')) === 'false', 'then no ready-made colour is marked');

await click('[data-attire="seaside"]');
await shoot('seaside');
check((await pressed('[data-attire="seaside"]')) === 'true' && (await page.locator('#training-panel [data-paint]').count()) === 2, 'the beach outfit: two parts to colour');
for (const dye of ['lagoon', 'coral', 'midnight']) {
  await click(`[data-dye="${dye}"]`);
  check((await pressed(`[data-dye="${dye}"]`)) === 'true', `${dye} is worn`);
  await shoot(`seaside-${dye}`);
}
await pick(1, '#7a2be0');
await shoot('seaside-own');
check((await share('seaside-own', violet)) > 0.02, 'the skirt takes a colour of its own');
const over = await page.evaluate(() => [...document.querySelectorAll('#training-panel *')].filter((e) => (e as HTMLElement).offsetParent && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && e.clientWidth > 0).map((e) => `${e.className || e.tagName}`).slice(0, 5));
check(over.length === 0, `nothing runs out of its box ${over.join(', ')}`);

await click('[data-hero="elian"]');
await shoot('elian-seaside');
check((await share('elian-seaside', teal)) > 0.02, 'his beach shirt is blue, as painted');
check((await page.textContent('#hero-card strong')) === (await page.textContent('#training-panel [data-hero="elian"]')), 'Elian stands there, by name too');
await pick(0, '#c81e1e');
await shoot('elian-own');
check((await share('elian-own', red)) > (await share('elian-seaside', red)) + 0.01, 'his shirt takes a colour of its own');
await click('[data-attire="traveller"]');
await pick(0, '#8c2020');
await shoot('elian-traveller');

// Back to her: own colours are kept, also after a reload; a ready-made one replaces them.
await click('[data-hero="seraphine"]');
await click('[data-attire="seaside"]');
check((await page.inputValue('#training-panel [data-paint="1"]')) === '#7a2be0', 'her own colours were kept');
await enter();
await page.click('#training-panel [data-tab="outfits"]');
await click('[data-attire="seaside"]');
check((await page.inputValue('#training-panel [data-paint="1"]')) === '#7a2be0', 'also after a reload');
await click('[data-dye="ivory"]');
await shoot('seaside-back');
check((await pressed('[data-dye="ivory"]')) === 'true' && (await share('seaside-back', violet)) < 0.02, 'a ready-made colour takes their place');
check((await page.evaluate("localStorage.getItem('aurelith.save.v1')")) === null, 'the journey is not touched');
check(errors.length === 0, `no console errors ${errors[0]?.slice(0, 200) ?? ''}`);
await closeBrowser(browser);
console.log(failed ? `${failed} failed` : 'OUTFITS PASS');
process.exit(failed ? 1 : 0);
