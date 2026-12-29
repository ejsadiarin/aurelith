/**
 * #255: a dash ends where its arrow says, and goes straight through what is slight (`SLIGHT`).
 * Real keys, fixed steps. Every dash (`STEERED`): in Emberwick at a street lantern and a fence, in Lastlight over open ground and at a house.
 *
 *   npm run dash:check      (production preview, ~40 s; SMOKE_URL=http://… for one that runs)
 */
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { STEERED } from '../src/combat/lastStep';
import { TOWN } from '../src/world/town';
import { emberwickPlacements } from '../src/world/village/Emberwick';
import { wield } from './lib/wield';

type Spot = { x: number; z: number; yaw: number };
type At = { x: number; y: number; z: number };
const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.DASH_PORT ?? 4198));
const browser = await launchChromium();
let failed = 0;
const check = (ok: boolean, text: string): void => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`);
};
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 640 } });
  const errors = captureErrors(page);
  await openGame(page, process.env.SMOKE_URL ?? preview!.url, 'play=1&sandbox=1&seed=5&debug=1&mute=1&quality=low');
  await waitForPlaying(page, { timeout: 90_000 });
  const step = (n: number, render = false): Promise<unknown> => debug(page, `__a.step(${n}, { render: ${render} })`);
  const hero = (): Promise<At> => debug<At>(page, '__a.state().player.pos');
  await debug(page, "(() => { __a.pause(); __a.settings.set('controls.castMode', 'click'); __a.teleport(660, 195); __a.hollow.hold(true); })()");
  await step(60);

  // Where to stand: some metres before the thing, with free ground on both sides of it, or before a wall.
  const find = (what: 'fence' | 'lantern' | 'open' | 'house'): Promise<Spot | null> => debug<Spot | null>(page, `(() => {
    const ray = (x, z, yaw, far) => __a.physics.raycast({ x, y: __a.terrain.heightAt(x, z) + 0.9, z }, { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) }, far);
    const free = (x, z, yaw, far) => [-0.7, 0, 0.7].every((s) => !ray(x + Math.cos(yaw) * s, z - Math.sin(yaw) * s, yaw, far));
    const flat = (x, z, yaw, far) => [0.25, 0.5, 0.75, 1].every((u) => Math.abs(__a.terrain.heightAt(x + Math.sin(yaw) * far * u, z + Math.cos(yaw) * far * u) - __a.terrain.heightAt(x, z)) < 0.8);
    // Straight across it, with room beyond for the whole of a long dash, or for as much as there is.
    const things = ${JSON.stringify(emberwickPlacements().filter((p) => p.kind === what).map(({ x, z, yaw }) => ({ x, z, yaw })))};
    if (things.length) {
      for (const room of [13, 9, 6, 4]) for (const p of things) for (let k = 0; k < ('${what}' === 'fence' ? 2 : 24); k++) {
        const yaw = p.yaw + k * ('${what}' === 'fence' ? Math.PI : 0.2618), x = p.x - Math.sin(yaw) * 3, z = p.z - Math.cos(yaw) * 3;
        if (free(x, z, yaw, 2.5) && ray(x, z, yaw, 4) && free(p.x + Math.sin(yaw) * 0.5, p.z + Math.cos(yaw) * 0.5, yaw, room) && flat(x, z, yaw, 10)) return { x, z, yaw };
      }
      return null;
    }
    for (let r = 8; r < 60; r += 2) for (let k = 0; k < 24; k++) for (let j = 0; j < 12; j++) {
      const a = k * 0.2618, yaw = j * 0.5236, x = ${TOWN.x} + Math.sin(a) * r, z = ${TOWN.z} + Math.cos(a) * r;
      if ('${what}' === 'open') { if (free(x, z, yaw, 17) && flat(x, z, yaw, 17)) return { x, z, yaw }; continue; }
      const hits = [-1.2, -0.6, 0, 0.6, 1.2].map((s) => { const h = ray(x + Math.cos(yaw) * s, z - Math.sin(yaw) * s, yaw, 6); return h ? Math.hypot(h[0] - x - Math.cos(yaw) * s, h[2] - z + Math.sin(yaw) * s) : 99; });
      if (Math.min(...hits) > 3 && Math.max(...hits) - Math.min(...hits) < 0.5 && ray(x, z, yaw, 6)) return { x, z, yaw };
    }
    return null;
  })()`);
  const spots: Record<string, Spot | null> = { lantern: await find('lantern'), fence: await find('fence') };
  await debug(page, `__a.teleport(${TOWN.x}, ${TOWN.z + 20})`);
  await step(90);
  for (const place of ['open', 'house'] as const) spots[place] = await find(place);
  for (const [place, spot] of Object.entries(spots)) check(spot !== null, `there is a place to try: ${place}`);

  /** A dash turns towards an enemy on its way, and Emberwick is raided. */
  const nobody = (): Promise<unknown> => debug(page, '__a.village.raid().raiders.forEach((r) => __a.hollow.hit(r.id, 1e9))');

  for (const [art, goes] of Object.entries(STEERED)) {
    await wield(page, art);
    const said: string[] = [];
    let good = true;
    // Later places wait until the skill is back.
    const first = Object.keys(spots).find((k) => spots[k]);
    for (const [place, spot] of Object.entries(spots)) {
      if (!spot) continue;
      const [sin, cos] = [Math.sin(spot.yaw), Math.cos(spot.yaw)];
      await debug(page, `(async () => { __a.village.restore(); __a.loadout.set(0, '${art}'); __a.teleport(${spot.x}, ${spot.z}); __a.view({ yaw: ${spot.yaw + Math.PI} }); await __a.step(${place === first ? 60 : 900}, { render: false }); })()`);
      // The first use of a weapon fetches its moves.
      if (place === first) await page.waitForTimeout(1500);
      await nobody();
      const from = await hero();
      const mark = await debug<{ clientX: number; clientY: number }>(page, `__a.aim.project(${spot.x + sin * 6}, __a.terrain.heightAt(${spot.x + sin * 6}, ${spot.z + cos * 6}), ${spot.z + cos * 6})`);
      await page.mouse.move(mark.clientX, mark.clientY);
      await step(2, true);
      await page.keyboard.press('KeyQ');
      await step(3, true);
      const arrow = (await debug<{ dash: At | null }>(page, '__a.aim.path()')).dash;
      await page.mouse.down();
      await step(1);
      await page.mouse.up();
      // The end of the dash itself: the last step in which the hero moved faster than anybody runs.
      let [last, end, peak] = [from, from, 0];
      for (let i = 0; i < 70; i++) {
        await step(1);
        const at = await hero();
        const pace = Math.hypot(at.x - last.x, at.z - last.z) * 60;
        peak = Math.max(peak, pace);
        if (pace > 12) end = at;
        last = at;
      }
      const went = Math.hypot(end.x - from.x, end.z - from.z);
      const gap = arrow ? Math.hypot(arrow.x - end.x, arrow.z - end.z) : NaN;
      const wall = await debug<number[] | null>(page, `__a.physics.raycast({ x: ${from.x}, y: ${from.y + 0.9}, z: ${from.z} }, { x: ${(end.x - from.x) / Math.max(went, 0.01)}, y: 0, z: ${(end.z - from.z) / Math.max(went, 0.01)} }, ${went})`);
      // Never through a house; straight through a post and a fence (3 m off), not round them: the body is 0.76 m wide.
      const aside = Math.abs((end.x - from.x) * cos - (end.z - from.z) * sin);
      const passes = place === 'house' ? went > 0.5 && wall === null : went > Math.min(goes * 0.7, 4) && (place === 'open' || aside < 0.4);
      if (!(gap < 0.45) || !passes) good = false;
      said.push(`${place} ${went.toFixed(1)} m (${gap.toFixed(2)} off${passes ? '' : `, ${aside.toFixed(2)} aside, wall ${wall ? 'met' : 'clear'}`})`);
    }
    check(good, `${art}: ${said.join(', ')}`);
  }
  check(errors.length === 0, `no console errors${errors.length ? `: ${errors[0]}` : ''}`);
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
console.log(failed ? `DASH FAIL (${failed})` : 'DASH OK');
process.exit(failed ? 1 : 0);
