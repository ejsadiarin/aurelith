/**
 * The kingdom's page of the map (#265), with real clicks: npm run map-kingdom:check
 * Its tab and the sign at the chart's edge turn the page both ways; in the capital the map opens on it by itself, the
 * hero's mark stands right, a pin holds there, and the small map shows the city soon after somebody is set down in it.
 */
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { KINGDOM } from '../src/world/kingdom/plan';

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

  await page.keyboard.press('Backquote');
  await settle();
  check((await map()).page === 'world', 'at home the map opens on the Halo Fields');
  await page.click('[data-page="kingdom"]');
  await settle();
  check((await map()).page === 'kingdom', 'the tab turns to the kingdom');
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
