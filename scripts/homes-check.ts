/**
 * In and out of Caldrath's doors (#286, #278), by the keys a player presses: the door of the tavern opens as one comes, one walks
 * in without a loading screen, sits, orders, speaks with the innkeeper and is shown the wares, walks out, and the door falls shut;
 * the walls hold and the camera stays in the room; the café and a shop the same way; full in the evening, quiet in the morning, dry in the rain.
 * SMOKE_URL= a running server; HOMES_ONLY=tavern,cafe,baker,smith,customers; pictures in .shots/homes/.
 */
import { mkdirSync } from 'node:fs';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { HOUSES, roomData, roomFor, toRoom, toWorld, within, type Place } from '../src/world/kingdom/rooms';

interface Rooms { ready: boolean; inside: { id: number; piece: string } | null; kinds: Array<{ kind: string; place: number | null; open: boolean; swing: number; shown: boolean }>; places: Array<Omit<Place, 'house'>> }

const own = process.env.SMOKE_URL ? null : await startPreview(4353);
const only = process.env.HOMES_ONLY?.split(',');
const browser = await launchChromium(false);
let bad = 0;
const check = (name: string, ok: boolean, more: unknown = ''): void => {
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'} ${name}${more !== '' ? `   ${typeof more === 'string' ? more : JSON.stringify(more)}` : ''}`);
};
try {
  mkdirSync('.shots/homes', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  await openGame(page, process.env.SMOKE_URL ?? own!.url, 'play=1&sandbox=1&seed=5&debug=1&mute=1');
  await waitForPlaying(page, { timeout: 120_000 });
  await debug(page, '(__a.mood.hour(20), __a.weather.set(0))');
  const rooms = (): Promise<Rooms> => debug<Rooms>(page, '__a.rooms()');
  const prompt = (): Promise<string> => page.evaluate(() => document.querySelector('#interaction-prompt:not(.hidden), .interaction:not(.hidden)')?.textContent?.replace(/\s+/g, ' ').trim() ?? '');
  const pos = (): Promise<{ x: number; y: number; z: number }> => debug(page, '(() => { const p = __a.state().player.pos; return { x: p.x, y: p.y, z: p.z }; })()');
  const shot = (name: string): Promise<unknown> => page.screenshot({ path: `.shots/homes/${name}.jpg`, type: 'jpeg', quality: 88 });
  const wait = (ms: number): Promise<void> => page.waitForTimeout(ms);
  await debug(page, `__a.teleport(${(await rooms()).places[0].x}, ${(await rooms()).places[0].z + 12})`);
  for (let i = 0; i < 80 && !((await rooms()).ready && (await debug<{ people: number } | null>(page, '__a.citizens()'))); i++) await wait(250);
  await wait(6000);
  const { places, ready } = await rooms();
  check('the rooms are there', ready, places.length);

  for (const piece of ['cd-tavern', 'cd-shop-cafe', 'cd-shop-baker', 'cd-shop-smith']) {
    const house = HOUSES[piece];
    const { kind } = house;
    if (only && !only.includes(kind)) continue;
    const p: Place = { ...places.find((q) => q.piece === piece)!, house };
    const { box, seats } = roomData(kind);
    const spot = (x: number, z: number): [number, number] => toWorld(p, x, z);
    const look = async (x: number, z: number): Promise<void> => {
      const [wx, wz] = spot(x, z);
      const at = await pos();
      await debug(page, `__a.view({ yaw: ${Math.atan2(wx - at.x, wz - at.z) + Math.PI}, pitch: 0.16 })`);
      // A step that way turns the hero, too.
      await page.keyboard.press('KeyW', { delay: 60 });
    };
    /** Set down there and turned to another place, both in the house's own frame. */
    const stand = async (x: number, z: number, toX: number, toZ: number, y = box[1]): Promise<void> => {
      const [wx, wz] = spot(x, z);
      await debug(page, `__a.teleport(${wx}, ${wz}, ${p.y + y + 1.2})`);
      await wait(250);
      await look(toX, toZ);
      await wait(450);
    };
    const walk = async (until: (u: number, v: number) => boolean, most = 4500): Promise<void> => {
      await page.keyboard.down('KeyW');
      for (let t = 0; t < most; t += 60) {
        const at = await pos();
        if (until(...toRoom(p, at.x, at.z))) break;
        await wait(60);
      }
      await page.keyboard.up('KeyW');
      await wait(300);
    };
    const mine = async (): Promise<Rooms['kinds'][number]> => (await rooms()).kinds.find((k) => k.kind === kind)!;
    const [wx, wz] = [house.way.x, house.way.z];

    await stand(wx, wz + 7, wx, wz, 0);
    await wait(900);
    // A customer may just be holding it open.
    for (let i = 0; i < 40 && house.door && (await mine()).swing > 0; i++) await wait(250);
    if (house.door) check(`${kind}: from the street the door is shut${house.open ? '' : ' and the room is not drawn'}`, !(await mine()).open && (house.open || !(await mine()).shown), await mine());
    await shot(`${kind}-street`);
    await walk((_, v) => v < box[5] - 1.2);
    let at = await pos();
    check(`${kind}: one walks in, onto its floor`, within(p, at.x, at.y, at.z) && Math.abs(at.y - p.y - box[1]) < 0.12, { at: toRoom(p, at.x, at.z).map((n) => +n.toFixed(2)), y: +(at.y - p.y).toFixed(2) });
    check(`${kind}: no loading, the room is there`, (await mine()).shown && (await rooms()).inside?.id === p.id);
    await wait(1200);
    await shot(`${kind}-in`);

    // The camera stays under its roof, whichever way one looks.
    const middle: [number, number] = kind === 'tavern' ? [0.2, -0.2] : kind === 'cafe' ? [2.4, -5.4] : kind === 'smith' ? [4.7, -2.6] : [0.2, -3.2];
    await stand(...middle, middle[0], middle[1] - 3);
    for (const turn of [0, 1.57, 3.14, 4.71]) {
      await debug(page, `__a.view({ yaw: ${p.yaw + turn}, pitch: 0.2 })`);
      await wait(700);
      const [ex, ey, ez] = await debug<number[]>(page, '__a.cameraState().position');
      const [u, v] = toRoom(p, ex, ez);
      // Through its open door it may look in from the step.
      const in_ = u > box[0] - 0.05 && u < box[3] + 0.05 && v > box[2] - 0.05 && v < (!house.door ? 1 : (await mine()).open && Math.abs(u - wx) < 0.8 ? wz + 0.6 : box[5] + 0.05) && ey - p.y < box[4] + 0.05 && ey - p.y > box[1];
      check(`${kind}: the camera is in the room, turned ${Math.round(turn * 57.3)}°`, in_, [u, v, ey - p.y].map((n) => +n.toFixed(2)));
      await shot(`${kind}-turn-${Math.round(turn * 57.3)}`);
    }
    // Straight at the back wall and at a side.
    for (const [x, z] of [[middle[0], box[2] - 6], [box[0] - 6, middle[1]], [box[3] + 6, middle[1]]]) {
      await stand(...middle, x, z);
      await walk(() => false, 2600);
      at = await pos();
      check(`${kind}: the walls hold`, within(p, at.x, at.y, at.z), toRoom(p, at.x, at.z).map((n) => +n.toFixed(2)));
    }

    if (seats.length > 0) {
    // Sits down on the first seat nobody has taken.
    let sat = false;
    for (const [x, y, z, turn] of seats) {
      if (y - box[1] > 0.6) continue;
      // From behind a bench at a table, from before one at a wall.
      const side = [-0.62, 0.62].find((d) => roomFor(kind, x + Math.sin(turn) * d, box[1], z + Math.cos(turn) * d, 0.2));
      if (side === undefined) continue;
      await stand(x + Math.sin(turn) * side, z + Math.cos(turn) * side, x, z);
      if (!/Sit down/.test(await prompt())) continue;
      await page.keyboard.press('KeyG');
      await wait(1900);
      sat = true;
      break;
    }
    const said = await prompt();
    check(`${kind}: one sits`, sat && (kind === 'baker' ? /Get up/.test(said) : /Order/.test(said)), said);
    await shot(`${kind}-seated`);
    if (sat && kind !== 'baker') {
      const purse = (): Promise<string> => page.evaluate(() => document.getElementById('shop-purse')?.textContent ?? '');
      await page.keyboard.press('KeyG');
      await wait(600);
      const had = await purse();
      await page.click('#panel-shop button[data-what="serve"]');
      await wait(300);
      check(`${kind}: what is served is paid`, (await purse()) !== had, `${had} → ${await purse()}`);
      await page.keyboard.press('Escape');
      await wait(400);
    }
    await page.keyboard.press('Escape');
    await wait(700);
    }

    // Speaks with whoever keeps the house, and is shown what there is.
    const [kx, , kz] = roomData(kind).spots.keeper[0];
    await stand(kx + (kind === 'tavern' ? 0.42 : kind === 'smith' ? 0.7 : 0), kz + 1.55, kx, kz);
    await wait(600);
    const talk = await prompt();
    check(`${kind}: the keeper can be spoken to`, /Talk to/.test(talk), talk);
    if (/Talk to/.test(talk)) {
      await page.keyboard.press('KeyG');
      await wait(1500);
      await shot(`${kind}-talk`);
      for (let i = 0; i < 6 && (await page.locator('.talk-choice, [data-choice]').count()) === 0; i++) {
        await page.keyboard.press('KeyG');
        await wait(500);
      }
      await page.keyboard.press('Digit1');
      await wait(500);
      await page.keyboard.press('KeyG');
      await wait(700);
      check(`${kind}: and shows what there is`, (await page.locator('#panel-shop .shop-row').count()) > 1);
      await page.keyboard.press('Escape');
      await wait(400);
    }

    // Out again, and the door falls shut.
    await stand(wx, box[5] - 1.6, wx, wz + 8);
    await walk((_, v) => v > wz + 5);
    at = await pos();
    await wait(1600);
    for (let i = 0; i < 40 && house.door && (await mine()).open; i++) await wait(250);
    check(`${kind}: out by the same door${house.door ? ', which shuts' : ''}`, !within(p, at.x, at.y, at.z) && (!house.door || !(await mine()).open), toRoom(p, at.x, at.z).map((n) => +n.toFixed(2)));
  }

  if (!only || only.includes('tavern')) {
    const p: Place = { ...places.find((q) => q.piece === 'cd-tavern')!, house: HOUSES['cd-tavern'] };
    const many = async (hour: number): Promise<number> => {
      await debug(page, `(__a.teleport(${p.x + 60}, ${p.z}), __a.mood.hour(${hour}))`);
      await wait(700);
      const [x, z] = toWorld(p, 0.2, -0.2);
      await debug(page, `__a.teleport(${x}, ${z}, ${p.y + 1.4})`);
      await wait(1200);
      return (await debug<{ inside: number }>(page, '__a.citizens()')).inside;
    };
    const [evening, morning] = [await many(20), await many(8.5)];
    check('the tavern is full in the evening and quiet in the morning', evening >= 11 && morning <= 5, { evening, morning });
    await shot('tavern-morning');
    await debug(page, '__a.weather.set(1, 1)');
    await wait(4500);
    const { top, cover } = await debug<{ top: number; cover: { roof: number } }>(page, '__a.weather.state()');
    check('no rain falls in the room: it stops at the roof', top > p.y + 3 && cover.roof > 0.8, { top: +(top - p.y).toFixed(1), roof: cover.roof });
    await shot('tavern-rain');
  }
  // #291: customers go in and out on their own: up the step, through an open door, and the door shuts behind them.
  if (!only || only.includes('customers')) {
    await debug(page, '(__a.mood.hour(12), __a.weather.set(0))');
    for (const piece of ['cd-shop-baker', 'cd-shop-jeweller', 'cd-shop-smith']) {
      const house = HOUSES[piece];
      const p: Place = { ...places.find((q) => q.piece === piece)!, house };
      const door = house.door!;
      const [hx, hz] = toWorld(p, door.x + 2.4, 5);
      await debug(page, `__a.teleport(${hx}, ${hz})`);
      await wait(600);
      const eye = toWorld(p, door.x + 1.6, 4.6);
      const aim = toWorld(p, door.x, -0.6);
      await debug(page, `__a.camera({ x: ${eye[0]}, y: ${p.y + 2}, z: ${eye[1]} }, { x: ${aim[0]}, y: ${p.y + 1.2}, z: ${aim[1]} })`);
      // Asked in the page at every frame: the way over a sill takes a second.
      const seen = await debug<{ crossings: number; shutOn: number; offStep: number; shutAgain: boolean }>(page, `new Promise((done) => {
        const out = { crossings: 0, shutOn: 0, offStep: 0, shutAgain: false };
        const before = new Map(); const from = performance.now(); let n = 0;
        const [c, s] = [${Math.cos(p.yaw)}, ${Math.sin(p.yaw)}];
        const look = () => {
          const kind = __a.rooms().kinds.find((k) => k.kind === '${house.kind}');
          const now = new Map();
          for (const q of __a.citizens().near) {
            if (q.calls !== ${p.id} || !q.moving) continue;
            const u = (q.x - ${p.x}) * c - (q.z - ${p.z}) * s, v = (q.x - ${p.x}) * s + (q.z - ${p.z}) * c;
            if (Math.abs(u - ${door.x}) > 1 || v < ${door.back - 1.5} || v > ${door.front + 1.5}) continue;
            now.set(q.who, v);
            const was = before.get(q.who);
            if (was !== undefined && (was - ${door.back}) * (v - ${door.back}) < 0) {
              out.crossings++;
              if (kind.place !== ${p.id} || kind.swing < 1) out.shutOn++;
              if (Math.abs(q.y - ${p.y + roomData(house.kind).box[1]}) > 0.15) out.offStep++;
            }
          }
          before.clear(); for (const [k, v] of now) before.set(k, v);
          if (out.crossings > 0 && !kind.open && kind.swing < 0.05) out.shutAgain = true;
          if ((out.crossings >= 2 && out.shutAgain) || performance.now() - from > 50000) done(out); else requestAnimationFrame(look);
        };
        look();
      })`);
      check(`${house.kind}: customers come and go through an open door, which shuts again`, seen.crossings >= 2 && seen.shutOn === 0 && seen.offStep === 0 && seen.shutAgain, seen);
      await shot(`customers-${house.kind}`);
    }
  }
  // A dev server refuses the fonts that lie outside its folder.
  const real = errors.filter((e) => !/status of 403/.test(e));
  check('no console errors', real.length === 0, real.slice(0, 3));
} finally {
  await closeBrowser(browser);
  await own?.stop();
}
process.exit(bad ? 1 : 0);
