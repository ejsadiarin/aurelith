/**
 * The emote wheel (#207) with real keys and mouse:
 *   SMOKE_URL=… npx tsx scripts/emote-check.ts [seraphine|elian]   → .shots/emotes/
 * Hold and point, tap and click, number keys, every slice seen from the front; walking ends a gesture; refused in a fight and in the air.
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { FEELINGS, GESTURES } from '../src/game/emotes';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const OUT = '.shots/emotes';
const hero = process.argv[2] ?? 'seraphine';
mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (ok: boolean, what: string): void => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
type State = { open: boolean; gesturing: boolean; mood: string };
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(8000);
const errors = captureErrors(page);
const state = (): Promise<State> => debug<State>(page, '__a.emotes.state()');
const step = (n: number): Promise<unknown> => debug(page, `__a.step(${n})`);
const shoot = (name: string, face = false): Promise<Buffer> =>
  debug(page, `(async () => { const h = __a.state().player.pos; __a.camera({ x: h.x + ${face ? 0.12 : 0.7}, y: h.y + ${face ? 1.66 : 1.3}, z: h.z + ${face ? 0.95 : 3.1} }, { x: h.x, y: h.y + ${face ? 1.62 : 0.95}, z: h.z }); await __a.step(1); })()`).then(() =>
    page.screenshot({ type: 'jpeg', quality: 88, path: `${OUT}/${hero}-${name}.jpg`, clip: { x: 390, y: 60, width: 500, height: 680 } }),
  );
const sheet = async (names: string[], columns: number, out: string): Promise<void> => {
  const tiles = await Promise.all(names.map((n) => sharp(`${OUT}/${hero}-${n}.jpg`).resize(300).toBuffer()));
  await sharp({ create: { width: 300 * columns, height: 408 * Math.ceil(names.length / columns), channels: 3, background: '#888' } }).composite(tiles.map((input, i) => ({ input, left: (i % columns) * 300, top: Math.floor(i / columns) * 408 }))).jpeg({ quality: 85 }).toFile(`${OUT}/${hero}-${out}.jpg`);
};

await openGame(page, process.env.SMOKE_URL ?? 'http://127.0.0.1:4171', `play=1&training=1&seed=1&debug=1&mute=1&hero=${hero}&weapon=${hero === 'elian' ? 'longsword' : 'staff'}`);
await waitForPlaying(page, { timeout: 60000 });
await debug(page, '__a.arts.face(0)');
const [cx, cy] = [560, 400];
await page.mouse.move(cx, cy);

// Hold, point up, let go: a wave.
await page.keyboard.down('KeyU');
await page.waitForTimeout(300);
check((await state()).open, 'held, the key opens the wheel');
await page.mouse.move(cx, cy - 170, { steps: 4 });
await page.screenshot({ path: `${OUT}/${hero}-wheel.jpg`, type: 'jpeg', quality: 90 });
await page.keyboard.up('KeyU');
await page.waitForTimeout(400);
let now = await state();
check(!now.open && now.gesturing, 'let go over a slice: the gesture goes');
await page.keyboard.down('KeyW');
await page.waitForTimeout(400);
await page.keyboard.up('KeyW');
check(!(await state()).gesturing, 'walking ends it');

// Tap, click a mood; tap, click the middle.
await page.waitForTimeout(500);
await page.mouse.move(cx, cy);
await page.keyboard.press('KeyU');
await page.waitForTimeout(300);
check((await state()).open, 'after a tap it stays open');
await page.mouse.move(cx, cy - 85, { steps: 4 });
await page.mouse.down();
await page.mouse.up();
await page.waitForTimeout(200);
now = await state();
check(!now.open && now.mood === FEELINGS[0].mood, `a click on a mood puts it on (${now.mood})`);
await page.mouse.move(cx, cy);
await page.keyboard.press('KeyU');
await page.mouse.down();
await page.mouse.up();
check(!(await state()).open, 'a click in the middle closes it');
await page.keyboard.press('KeyU');
await page.keyboard.press('Escape');
check(!(await state()).open && (await page.evaluate("document.querySelector('.emote-wheel').hidden")) === true, 'Esc closes it');
await page.keyboard.press('KeyU');
await page.keyboard.press('Digit7');
await page.waitForTimeout(250);
check((await state()).gesturing, 'number 7 bows');

// Every slice, from the front.
await debug(page, '__a.pause()');
await debug(page, '__a.step(420, { render: false })');
await debug(page, "document.querySelector('.hud, #hud')?.style.setProperty('visibility', 'hidden')");
await debug(page, '__a.arts.face(0)');
for (const g of GESTURES) {
  await debug(page, `__a.emotes.gesture('${g.id}')`);
  await step(g.id === 'wave' ? 95 : 66);
  if (!(await state()).gesturing) check(false, `${g.name} goes`);
  await shoot(g.id);
  await step(26);
  await shoot(`${g.id}-2`);
}
await sheet(GESTURES.flatMap((g) => [g.id, `${g.id}-2`]), 10, 'gestures');
await debug(page, "__a.emotes.gesture('no')");
await step(320);
check(!(await state()).gesturing, 'a gesture that is no loop ends by itself');
for (const f of FEELINGS) {
  await debug(page, `__a.emotes.feel('${f.id}')`);
  await step(50);
  await shoot(`face-${f.id}`, true);
}
await sheet(FEELINGS.map((f) => `face-${f.id}`), 6, 'moods');
await step(400);
check((await state()).mood === 'calm', 'a mood fades after its time');

// In the air: no.
await openGame(page, process.env.SMOKE_URL ?? 'http://127.0.0.1:4171', `play=1&sandbox=1&seed=5&debug=1&mute=1&hero=${hero}`);
await waitForPlaying(page, { timeout: 60000 });
await page.mouse.move(cx, cy);
await page.keyboard.press('KeyU');
check((await state()).open, 'it opens in the valley');
await page.keyboard.press('KeyU');
check(!(await state()).open, 'the key closes it again');
await page.keyboard.down('Space');
await page.waitForTimeout(250);
await page.keyboard.press('KeyU');
check(!(await state()).open, 'not in the air');
await page.keyboard.up('Space');
await page.waitForTimeout(1200);
await page.keyboard.press('KeyU');
const before = (await state()).open;
await debug(page, "(() => { const h = __a.state().player.pos; __a.spawnEnemy('husk', h.x + 4, h.z + 1); __a.spawnEnemy('husk', h.x - 4, h.z + 1); })()");
await page.waitForFunction('!window.__aurelith.emotes.state().open', null, { timeout: 8000 }).catch(() => {});
check(before && !(await state()).open, 'a fight closes it');
await page.keyboard.press('KeyU');
check(!(await state()).open, 'and it stays shut in a fight');
check(errors.length === 0, `no console errors ${errors[0]?.slice(0, 200) ?? ''}`);
await closeBrowser(browser);
process.exit(failed ? 1 : 0);
