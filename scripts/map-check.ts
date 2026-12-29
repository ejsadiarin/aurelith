/**
 * The world map (#137), in a production preview with real keys and mouse:
 * the minimap click and the key open it, Esc and the key close it (also from
 * the journal), the hero's mark stands right at five places, wheel, drag and
 * "back to me" work, a click names a place, a kindled shrine shows as such,
 * the key is listed and rebindable, and it opens without a hitch.
 *
 *   npm run map:check       # previews dist/ (run `npm run build` first); MAP_SHOTS=0 skips pictures
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

interface Box {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
interface MapState {
  open: boolean;
  ready: boolean;
  openMs: number;
  longestSlice: number;
  paintMs: number;
  scale: number;
  centre: { x: number; z: number };
  size: { w: number; h: number };
  player: { x: number; z: number };
  boxes: Box[];
  chosen: string | null;
  trees: number;
}

const SHOTS = process.env.MAP_SHOTS !== '0';
const OUT = 'docs/shots/137';

async function main(): Promise<void> {
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.MAP_PORT ?? 4197));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = captureErrors(page);
  let failed = false;
  const check = (ok: boolean, message: string): void => {
    failed ||= !ok;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${message}`);
  };
  const map = (): Promise<MapState> => debug<MapState>(page, '__a.map.state()');
  const player = (): Promise<{ x: number; z: number }> => debug(page, '__a.state().player.pos');
  const settle = (ms = 250): Promise<void> => page.waitForTimeout(ms);
  /** The canvas's place on the page. */
  const canvas = (): Promise<{ x: number; y: number }> => page.evaluate(() => document.querySelector('.wm-canvas')!.getBoundingClientRect().toJSON());
  /** Where the hero's mark really is on the page. */
  const marker = (): Promise<{ x: number; y: number }> => page.evaluate(() => document.querySelector('.wm-me')!.getBoundingClientRect().toJSON());
  const shot = async (name: string): Promise<void> => {
    if (!SHOTS) return;
    mkdirSync(OUT, { recursive: true });
    await page.addStyleTag({ content: '#aurelith-perf { display: none !important; }' });
    await settle(1800);
    const png = await page.screenshot();
    let quality = 88;
    let out = await sharp(png).webp({ quality }).toBuffer();
    while (out.length > 295_000 && quality > 40) out = await sharp(png).webp({ quality: (quality -= 6) }).toBuffer();
    await sharp(out).toFile(`${OUT}/${name}.webp`);
  };
  const drag = async (dx: number, dy: number): Promise<void> => {
    const box = await canvas();
    await page.mouse.move(box.x + 700, box.y + 400);
    await page.mouse.down();
    await page.mouse.move(box.x + 700 + dx, box.y + 400 + dy, { steps: 6 });
    await page.mouse.up();
  };

  /** Real touch points through the protocol: down, each step of the way, up. */
  const touch = await page.context().newCDPSession(page);
  type Finger = { x: number; y: number; id: number };
  const fingers = async (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: Finger[]): Promise<void> => {
    await touch.send('Input.dispatchTouchEvent', { type, touchPoints });
  };

  try {
    await openGame(page, url, 'play=1&sandbox=1&seed=5&debug=1&mute=1');
    await waitForPlaying(page, { timeout: 120_000 });
    await settle(1200);

    // Opening and closing.
    await page.click('#btn-map');
    await settle();
    check((await map()).open, 'a click on the minimap opens the map');
    const still = await player();
    await page.keyboard.down('KeyW');
    await settle(500);
    await page.keyboard.up('KeyW');
    const after = await player();
    check(Math.hypot(after.x - still.x, after.z - still.z) < 0.05, 'the game stands still behind it');
    await page.keyboard.press('Escape');
    await settle();
    check(!(await map()).open, 'Esc closes it');
    check((await page.locator('#panel-journal.is-visible').count()) === 0, 'and that Esc opens nothing else');
    await page.keyboard.press('Backquote');
    await settle();
    check((await map()).open, 'its key (O) opens it');
    await page.keyboard.press('Backquote');
    await settle();
    check(!(await map()).open, 'its key closes it');
    await page.keyboard.press('Escape');
    await settle();
    await page.keyboard.press('Backquote');
    await settle();
    check((await map()).open && (await page.locator('#panel-journal.is-visible').count()) === 0, 'from the pause journal the key swaps to the map');
    await page.keyboard.press('KeyB');
    await settle();
    check(!(await map()).open && (await page.locator('#panel-gear.is-visible').count()) === 1, 'the backpack key leaves the map for the backpack');
    await page.keyboard.press('Escape');
    await settle();

    await page.keyboard.press('Backquote');
    await page.waitForFunction('window.__aurelith.map.state().ready', undefined, { timeout: 60_000 });
    await page.keyboard.press('Backquote');
    await settle();

    // The mark at five places; each mark on the chart is drawn from the world's own constants.
    const places: Array<[string, number, number]> = [
      ['verdant', -26, 12],
      ['court', 400, -300],
      ['lighthouse', 500, 962],
      ['temple', -808, -769],
      ['emberwick', 670, 195],
    ];
    for (const [id, x, z] of places) {
      // A few metres off, clear of whatever stands on the spot.
      await debug(page, `__a.teleport(${x + 3}, ${z + 4})`);
      await settle(900);
      await page.keyboard.press('Backquote');
      await settle(400);
      const state = await map();
      const hero = await player();
      const box = state.boxes.find((b) => b.id === id);
      const at = await marker();
      const origin = await canvas();
      const expected = { x: origin.x + (hero.x - state.centre.x) * state.scale + state.size.w / 2, y: origin.y + (hero.z - state.centre.z) * state.scale + state.size.h / 2 };
      const miss = Math.hypot(at.x - expected.x, at.y - expected.y);
      // Against the place's own mark: apart by exactly the metres between them.
      const gap = box ? Math.hypot(at.x - (origin.x + box.x + box.w / 2) - (hero.x - x) * state.scale, at.y - (origin.y + box.y + box.h / 2) - (hero.z - z) * state.scale) : Infinity;
      check(miss < 1.5 && gap < 3, `${id}: the mark is where the hero is (${miss.toFixed(1)} px from the world position, ${gap.toFixed(1)} px against the place's mark)`);
      await page.keyboard.press('Backquote');
      await settle();
    }

    // Zoom, drag, back to me, and a click on a place.
    await debug(page, '__a.teleport(0, 12)');
    await settle(900);
    await page.keyboard.press('Backquote');
    await settle();
    const first = await map();
    check(first.openMs < 100, `opens again in ${first.openMs.toFixed(1)} ms`);
    await shot('map-1440');
    const box = await canvas();
    await page.mouse.move(box.x + 500, box.y + 300);
    await page.mouse.wheel(0, -400);
    await settle();
    const near = await map();
    check(near.scale > first.scale * 1.5, `the wheel zooms in (${first.scale.toFixed(2)} → ${near.scale.toFixed(2)} px/m)`);
    await drag(-220, 90);
    await settle();
    const dragged = await map();
    check(dragged.centre.x > near.centre.x + 50 && dragged.centre.z < near.centre.z - 20, 'a drag pans');
    await page.click('[data-map="me"]');
    await settle();
    const home = await map();
    check(Math.hypot(home.centre.x - home.player.x, home.centre.z - home.player.z) < 1, '“back to me” centres on the hero');
    await page.click('[data-map="in"]');
    await settle();
    const stepped = await map();
    await page.click('[data-map="out"]');
    await settle();
    check(stepped.scale > home.scale && Math.abs((await map()).scale - home.scale) < 0.01, 'the + and − buttons zoom');
    // Pinch: two fingers zoom about the point between them, one goes on to pan.
    await debug(page, '__a.map.look(0, 0, 0.8)');
    await settle();
    const before = await map();
    const mid = { x: box.x + 420, y: box.y + 280 };
    const under = (s: MapState): { x: number; z: number } => ({ x: s.centre.x + (mid.x - box.x - s.size.w / 2) / s.scale, z: s.centre.z + (mid.y - box.y - s.size.h / 2) / s.scale });
    const pair = (spread: number): Finger[] => [{ x: mid.x - spread, y: mid.y, id: 1 }, { x: mid.x + spread, y: mid.y, id: 2 }];
    await fingers('touchStart', [pair(60)[0]]);
    await fingers('touchStart', pair(60));
    for (let spread = 70; spread <= 150; spread += 10) await fingers('touchMove', pair(spread));
    await settle();
    const pinched = await map();
    const drift = Math.hypot(under(pinched).x - under(before).x, under(pinched).z - under(before).z) * pinched.scale;
    check(Math.abs(pinched.scale / before.scale - 2.5) < 0.1 && drift < 6, `a pinch zooms about the point between the fingers (×${(pinched.scale / before.scale).toFixed(2)}, ${drift.toFixed(1)} px adrift)`);
    // `touchEnd` with one finger listed lifts that one only.
    const [left, right] = pair(150);
    await fingers('touchEnd', [right]);
    for (let k = 1; k <= 6; k++) await fingers('touchMove', [{ ...left, x: left.x - k * 25 }]);
    await fingers('touchEnd', []);
    await settle();
    const slid = await map();
    check(slid.centre.x > pinched.centre.x + 40 && Math.abs(slid.scale - pinched.scale) < 0.001 && slid.chosen === pinched.chosen, `one finger lifted, the other pans on and picks nothing (${(slid.centre.x - pinched.centre.x).toFixed(0)} m, ×${(slid.scale / pinched.scale).toFixed(3)})`);
    await fingers('touchStart', [pair(150)[0]]);
    await fingers('touchStart', pair(150));
    for (let spread = 140; spread >= 60; spread -= 10) await fingers('touchMove', pair(spread));
    await fingers('touchEnd', []);
    await settle();
    check((await map()).scale < slid.scale * 0.5 && (await page.evaluate(() => window.visualViewport?.scale)) === 1, 'fingers drawn together zoom out, and the page itself does not');
    // A trackpad's pinch is a ctrl+wheel in small steps.
    const still0 = (await map()).scale;
    await page.mouse.move(mid.x, mid.y);
    await page.keyboard.down('Control');
    for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -8);
    await page.keyboard.up('Control');
    await settle();
    const tracked = (await map()).scale / still0;
    check(tracked > 1.4 && tracked < 1.9, `a trackpad pinch zooms (×${tracked.toFixed(2)})`);
    check((await map()).trees > 1000, `the chart draws the world's own trees (${(await map()).trees})`);
    await debug(page, '__a.map.look(300, -200, 0.9)');
    await settle();
    const court = (await map()).boxes.find((b) => b.id === 'court');
    if (court) await page.mouse.click(box.x + court.x + court.w / 2, box.y + court.y + court.h / 2);
    await settle();
    const card = await page.locator('.wm-card').innerText().catch(() => '');
    check(/Hollow Court/.test(card) && /champion/.test(card) && (await map()).chosen === 'court', `a click names the place (“${card.split('\n')[0]}”)`);
    await shot('map-1440-card');
    for (let i = 0; i < 8; i++) await page.mouse.wheel(0, 600);
    await settle();
    await shot('map-1440-world');
    // A very wide screen: the margin is painted to the frame.
    await page.setViewportSize({ width: 2560, height: 1080 });
    await settle(1200);
    await shot('map-2560-world');
    await page.setViewportSize({ width: 1440, height: 900 });
    await settle(800);
    const overlap = (await map()).boxes.some((a, i, all) => all.some((b, j) => i < j && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h));
    check(!overlap, 'no mark or name covers another');
    // #253: a pin by right click, gone by another; a pin from the card, on the way in the view; a town to travel to.
    await debug(page, '__a.map.look(0, 60, 0.9)');
    await settle();
    const pinned = async (): Promise<{ x: number; z: number; name: string | null } | null> => (await debug<{ pin: { x: number; z: number; name: string | null } | null }>(page, '__a.map.state()')).pin;
    const spot = await debug<{ x: number; y: number }>(page, '__a.map.project(80, 150)');
    await page.mouse.click(box.x + spot.x, box.y + spot.y, { button: 'right' });
    await settle();
    const set = await pinned();
    check(set !== null && Math.hypot(set.x - 80, set.z - 150) < 2, 'a right click sets a pin there');
    await page.mouse.click(box.x + spot.x, box.y + spot.y, { button: 'right' });
    await settle();
    check((await pinned()) === null, 'another one takes it away');
    await page.mouse.click(box.x + spot.x, box.y + spot.y);
    await settle();
    await page.click('[data-card="pin"]');
    await settle();
    await page.click('.wm-close');
    await settle(600);
    check(!(await map()).open, 'the × closes it');
    const hero = await player();
    const says = await page.locator('.pin-sign b').innerText();
    check(Math.abs(parseInt(says, 10) - Math.hypot(80 - hero.x, 150 - hero.z)) < 8, `the pin stands in the view with the way to it (${says})`);
    await debug(page, '__a.teleport(80, 152)');
    await settle(600);
    check((await pinned()) === null && !(await page.locator('.pin-sign').isVisible()), 'and is gone when the hero is there');
    // Emberwick last: the first arrival there brings the raid, and nobody travels out of a fight.
    for (const [id, x, z] of [['lastlight', -20, 460], ['emberwick', 670, 195]] as const) {
      await page.keyboard.press('Backquote');
      await settle();
      await debug(page, `__a.map.look(${x}, ${z}, 0.9)`);
      await settle();
      const town = (await map()).boxes.find((b) => b.id === id)!;
      await page.mouse.click(box.x + town.x + town.w / 2, box.y + town.y + town.h / 2);
      await settle();
      await page.click('[data-card="travel"]');
      await settle(2000);
      const there = await player();
      check(Math.hypot(there.x - x, there.z - z) < 30 && !(await map()).open, `the map takes the hero to ${id}`);
    }
    await debug(page, '__a.teleport(0, 12)');
    await settle(900);

    // A kindled shrine.
    await debug(page, "__a.siege.begin('verdant')");
    for (let i = 0; i < 60; i++) {
      const lit = await debug<string[]>(page, '__a.siege.state().lit');
      if (lit.includes('verdant')) break;
      await debug(page, '(() => { for (const e of __a.hollow.list()) __a.hollow.hit(e.id, 100000, 0); })()');
      await settle(500);
    }
    await settle(800);
    await page.keyboard.press('Backquote');
    await settle();
    await debug(page, '__a.map.look(-6, -8, 3)');
    const lit = (await map()).boxes.find((b) => b.id === 'verdant');
    if (lit) await page.mouse.click(box.x + lit.x + lit.w / 2, box.y + lit.y + lit.h / 2);
    await settle();
    const header = await page.locator('.wm-where').innerText();
    const shrine = await page.locator('.wm-card').innerText().catch(() => '');
    check(/1 of 3/.test(header) && /Kindled/.test(shrine), 'a kindled stone shows as kindled');
    await shot('map-1440-shrines');
    await page.keyboard.press('Escape');
    await settle(900);
    if (SHOTS) await page.screenshot({ clip: { x: 1240, y: 0, width: 200, height: 190 } }).then((png) => sharp(png).webp({ quality: 90 }).toFile(`${OUT}/minimap-1440.webp`));

    // A smaller screen.
    await page.setViewportSize({ width: 1280, height: 720 });
    await settle(800);
    await page.keyboard.press('Backquote');
    await settle();
    const small = await map();
    check(small.open && small.size.w <= 1280 && small.size.h <= 720, `fits 1280×720 (chart ${small.size.w}×${small.size.h})`);
    await shot('map-1280');
    for (let i = 0; i < 8; i++) await page.mouse.wheel(0, 600);
    await settle();
    await shot('map-1280-world');
    await page.keyboard.press('Escape');
    await settle();

    // Listed in settings, and rebindable.
    await debug(page, "__a.settings.open('controls')");
    await settle(500);
    check((await page.getByText('World map (also a click on the minimap)').count()) > 0, 'the settings list its key');
    await debug(page, '__a.settings.close()');
    await settle();
    await debug(page, "__a.settings.set('controls.bindings', { ...__a.settings.get('controls.bindings'), map: 'KeyU' })").catch(async () => debug(page, "__a.settings.set('controls.bindings.map', 'KeyU')"));
    await settle();
    await page.keyboard.press('KeyU');
    await settle();
    check((await map()).open && (await page.locator('#btn-map kbd').innerText()) === 'U', 'a rebound key opens it and the minimap shows it');
    await page.keyboard.press('KeyU');
    await settle();

    // The Training Grounds lie on no map.
    await debug(page, '__a.start({ training: true })');
    await settle(2500);
    await page.keyboard.press('KeyU');
    await settle();
    check(!(await map()).open, 'no map in the Training Grounds');

    const state = await map();
    check(state.longestSlice < 25, `painting never held a frame: longest slice ${state.longestSlice.toFixed(1)} ms, ${state.paintMs.toFixed(0)} ms in all`);
    check(errors.length === 0, `no console errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  process.exitCode = failed ? 1 : 0;
}

await main();
