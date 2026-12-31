/**
 * The kingdom's page of the map (#265), with real clicks: npm run map-kingdom:check
 * Its tab and the sign at the chart's edge turn the page both ways; in the capital the map opens on it by itself, the
 * hero's mark stands right, a pin holds there, and the small map shows the city soon after somebody is set down in it.
 * The map takes nobody to the capital who has not walked through its gate; afterwards it does, after a reload as well.
 * MAP_SHOTS=dir keeps pictures of the page before and after and of the arrival.
 */
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { AXIS, KINGDOM, onAxis } from '../src/world/kingdom/plan';
import { KINGDOM_PLACES } from '../src/ui/map/places';

interface State {
  open: boolean;
  page: string;
  ready: boolean;
  scale: number;
  longestSlice: number;
  centre: { x: number; z: number };
  size: { w: number; h: number };
  boxes: Array<{ id: string; x: number; y: number; w: number; h: number }>;
  pin: { x: number; z: number } | null;
}
const own = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.MAP_PORT ?? 4198));
const browser = await launchChromium(false);
let failed = false;
const check = (ok: boolean, message: string): void => {
  failed ||= !ok;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${message}`);
};
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = captureErrors(page);
  await openGame(page, process.env.SMOKE_URL ?? own!.url, 'play=1&sandbox=1&seed=5&debug=1&mute=1');
  await waitForPlaying(page, { timeout: 120_000 });
  const map = (): Promise<State> => debug<State>(page, '__a.map.state()');
  const origin = (): Promise<{ x: number; y: number }> => page.evaluate(() => document.querySelector('.wm-canvas')!.getBoundingClientRect().toJSON());
  const settle = (ms = 350): Promise<void> => page.waitForTimeout(ms);
  const player = (): Promise<{ x: number; y: number; z: number }> => debug(page, '__a.state().player.pos');
  const shot = async (name: string): Promise<void> => {
    // The perf HUD of a debug run hides the card.
    if (process.env.MAP_SHOTS) await page.screenshot({ path: `${process.env.MAP_SHOTS}/${name}.jpg`, quality: 88, type: 'jpeg' });
  };
  /** Seconds until the small map shows more than bare paper. */
  const smallMap = (): Promise<number> =>
    page.evaluate<number>(`new Promise((done) => {
      const map = document.getElementById('minimap'), c = document.createElement('canvas'), from = performance.now();
      c.width = c.height = 116;
      const g = c.getContext('2d', { willReadFrequently: true });
      const look = () => {
        g.drawImage(map, 0, 0, 116, 116);
        const d = g.getImageData(20, 20, 76, 76).data, seen = new Set();
        for (let i = 0; i < d.length; i += 4) seen.add(((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3));
        const s = (performance.now() - from) / 1000;
        if (seen.size > 550 || s > 30) done(s); else setTimeout(look, 50);
      };
      setTimeout(look, 120);
    })`);
  /** Open the map on the kingdom's page from afar: what its card offers. */
  const offer = async (): Promise<{ says: string; travel: boolean }> => {
    await page.keyboard.press('Backquote');
    await settle();
    if ((await map()).page !== 'kingdom') await page.click('[data-page="kingdom"]');
    await settle();
    return { says: await page.locator('.wm-card').innerText(), travel: (await page.locator('[data-card="travel"]').count()) > 0 };
  };

  await page.addStyleTag({ content: '#aurelith-perf { display: none !important; }' });
  // First of all, before anybody has turned to its page. It once took 6 s; the arrival's own long frames (about 1 s) count here.
  await debug(page, `__a.teleport(${onAxis(KINGDOM.capital.r + 24).join(', ')})`);
  const shown = await smallMap();
  check(shown < 2.5, `the small map shows the city ${shown.toFixed(1)} s after somebody is set down before it`);
  await debug(page, '__a.teleport(-20, 460)');
  await settle(600);
  await page.keyboard.press('Backquote');
  await settle();
  check((await map()).page === 'world', 'at home the map opens on the Halo Fields');
  await page.click('[data-page="kingdom"]');
  await settle();
  check((await map()).page === 'kingdom', 'the tab turns to the kingdom');
  const far = await page.locator('.wm-card').innerText();
  check(/Walk through the city gate once/.test(far) && (await page.locator('[data-card="travel"]').count()) === 0, 'before the visit it says how to get there, and takes nobody');
  await shot('locked');
  for (const [from, to] of [['kingdom', 'world'], ['world', 'kingdom']]) {
    // The sign hangs at the edge: from far out it is in sight.
    await debug(page, `__a.map.look(${from === 'kingdom' ? '-1700, 400' : '-600, 300'}, 0.01)`);
    await settle();
    const sign = (await map()).boxes.find((b) => b.id === to || b.id.includes(to) || b.id.startsWith('sign'));
    const at = await origin();
    if (sign) await page.mouse.click(at.x + sign.x + sign.w / 2, at.y + sign.y + sign.h / 2);
    await settle();
    check((await map()).page === to, `the sign at the edge of “${from}” turns to “${to}”${sign ? '' : ` (no sign among ${(await map()).boxes.map((b) => b.id).join(' ')})`}`);
  }
  await page.keyboard.press('Backquote');
  // On foot from the bridge before the gate, down the street: still closed outside, open inside.
  const [ox, oz] = onAxis(KINGDOM.capital.r + 24);
  await debug(page, `__a.teleport(${ox}, ${oz})`);
  const outside = await offer();
  check(!outside.travel, 'at the foot of the gate the map does not take anybody there yet');
  await page.keyboard.press('Backquote');
  await settle();
  await debug(page, `__a.view({ yaw: ${Math.atan2(AXIS.x, AXIS.z)}, pitch: 0.12 })`);
  await page.keyboard.down('KeyW');
  const from = (p: { x: number; z: number }): number => Math.hypot(p.x - KINGDOM.capital.x, p.z - KINGDOM.capital.z);
  for (let i = 0; i < 60 && from(await player()) > KINGDOM.capital.r - 20; i++) await settle(250);
  await page.keyboard.up('KeyW');
  const inside = from(await player());
  check(inside <= KINGDOM.capital.r - 20, `the hero walks through the gate (${(KINGDOM.capital.r - inside).toFixed(0)} m inside)`);
  await debug(page, '__a.save()');
  await debug(page, '__a.teleport(-20, 460)');
  await settle(800);
  const after = await offer();
  check(after.travel && !/Walk through/.test(after.says), 'having been inside, the map offers the way');
  await shot('open');
  await page.keyboard.press('Backquote');
  await settle();

  // A new day: the save is taken up from the title, and the map used before the far city is raised.
  await openGame(page, process.env.SMOKE_URL ?? own!.url, 'seed=5&debug=1&mute=1');
  await page.waitForSelector('#btn-continue', { state: 'visible', timeout: 60_000 });
  await page.click('#btn-continue');
  await waitForPlaying(page, { timeout: 60_000 });
  await page.addStyleTag({ content: '#aurelith-perf { display: none !important; }' });
  await settle(200);
  const again = await offer();
  check(again.travel, 'and still does after a reload');
  if (again.travel) {
    const { travel } = KINGDOM_PLACES.find((p) => p.id === 'gate')!;
    await page.click('[data-card="travel"]');
    await page.waitForFunction(`Math.hypot(__aurelith.state().player.pos.x - ${travel!.x}, __aurelith.state().player.pos.z - ${travel!.z}) < 3`, undefined, { timeout: 30_000 }).catch(() => undefined);
    const map1 = await smallMap();
    await page.waitForSelector('.travel-curtain', { state: 'detached', timeout: 10_000 });
    await shot('arrival');
    const there = await player();
    check(Math.hypot(there.x - travel!.x, there.z - travel!.z) < 1, 'the map sets the hero down inside the gate');
    check(map1 < 1.5, `with the city on the small map ${map1.toFixed(1)} s later`);
    await settle(1200);
    const stood = await player();
    const { level } = KINGDOM.capital;
    check(Math.abs(stood.y - there.y) < 0.05 && Math.abs(stood.y - level) < 0.6, `standing on the street (${stood.y.toFixed(2)} m; the lower city lies at ${level} m)`);
    await page.keyboard.down('KeyW');
    await settle(1500);
    await page.keyboard.up('KeyW');
    const gone = from(there) - from(await player());
    check(gone > 4, `free to walk toward the castle (${gone.toFixed(1)} m in 1.5 s)`);
  }

  const [x, z] = [KINGDOM.capital.x + 320, KINGDOM.capital.z + 30];
  await debug(page, `__a.teleport(${x}, ${z})`);
  const began = Date.now();
  await page.keyboard.press('Backquote');
  await settle();
  check((await map()).page === 'kingdom', 'in the capital it opens on the kingdom');
  await page.waitForFunction('window.__aurelith.map.state().ready', undefined, { timeout: 40_000 });
  console.log(`     painted ${((Date.now() - began) / 1000).toFixed(1)} s after the hero was set down`);
  const s = await map();
  const hero = await debug<{ x: number; z: number }>(page, '__a.state().player.pos');
  const at = await origin();
  const me = await page.evaluate(() => document.querySelector('.wm-me')!.getBoundingClientRect().toJSON() as { x: number; y: number });
  const miss = Math.hypot(me.x - at.x - s.size.w / 2 - (hero.x - s.centre.x) * s.scale, me.y - at.y - s.size.h / 2 - (hero.z - s.centre.z) * s.scale);
  check(miss < 1.5, `the hero's mark stands right (${miss.toFixed(1)} px off)`);
  const goal = [KINGDOM.capital.x + 60, KINGDOM.capital.z + 330];
  const spot = await debug<{ x: number; y: number }>(page, `(() => { __a.map.look(${goal[0]}, ${goal[1]}, 0.9); return __a.map.project(${goal[0]}, ${goal[1]}); })()`);
  await page.mouse.click(at.x + spot.x, at.y + spot.y, { button: 'right' });
  await settle();
  const { pin, longestSlice } = await map();
  check(pin !== null && Math.hypot(pin.x - goal[0], pin.z - goal[1]) < 2, 'a right click sets a pin in the capital');
  check(longestSlice < 25, `painting never held a frame long (${longestSlice.toFixed(1)} ms at most)`);
  await page.keyboard.press('Backquote');
  check(errors.length === 0, `no errors${errors.length ? `: ${errors[0].slice(0, 300)}` : ''}`);
} finally {
  await closeBrowser(browser);
  await own?.stop();
}
process.exit(failed ? 1 : 0);
