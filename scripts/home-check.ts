/**
 * The house one can walk into (#236), played with real keys (production preview, about 30 s):
 *  - shut, its door keeps the hero out; G opens it and the way leads in, onto the wooden floor
 *  - no wall lets them through, the camera stays in the room
 *  - G at the couch sits them down, a step gets them up; the same with the bed
 *  - out again, and the door shuts behind them
 *
 *   npm run home:check    (HOME_PORT=5213, SMOKE_URL for a preview that is up)
 */
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { HOME, homeToWorld, insideHome, REST_SPOTS, worldToHome } from '../src/world/village/home';

const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.HOME_PORT ?? 5213));
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
const errors = captureErrors(page);
let failed = 0;
const check = (ok: boolean, text: string, detail: unknown = ''): void => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}${ok ? '' : ` — ${JSON.stringify(detail)}`}`);
};
interface Home { open: boolean; level: number; rest: string | null; settled: number }
const home = (): Promise<Home> => debug<Home>(page, '__a.village.home()');
const prompt = (): Promise<string> => debug<string>(page, '__a.village.interact()');
const hero = async (): Promise<{ x: number; z: number; y: number; inside: boolean }> => {
  const p = await debug<{ x: number; y: number; z: number }>(page, '__a.state().player.pos');
  return { ...worldToHome(p.x, p.z), y: p.y, inside: insideHome(p.x, p.z) };
};
/** Set down in the house's own place, looking its way (0 = out of the front). */
const place = async (x: number, z: number, look: number): Promise<void> => {
  const at = homeToWorld(x, z);
  await debug(page, `(() => { __a.teleport(${at.x}, ${at.z}, __a.village.home().level + 2); __a.view({ yaw: ${HOME.yaw + look + Math.PI}, pitch: 0.2 }); })()`);
  await page.waitForTimeout(400);
};
const walk = async (ms: number): Promise<void> => {
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(ms);
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(250);
};
const press = async (): Promise<void> => {
  await page.keyboard.press('KeyG');
  await page.waitForTimeout(1700);
};

try {
  await openGame(page, process.env.SMOKE_URL ?? preview!.url, 'play=1&sandbox=1&seed=7&debug=1&quality=low&mute=1');
  await waitForPlaying(page, { timeout: 90_000 });
  await place(HOME.door.x, HOME.halfZ + 2, Math.PI);
  check(!(await home()).open, 'the door is shut at first', await home());
  await walk(1400);
  let at = await hero();
  check(!at.inside, 'shut, it keeps the hero out', at);
  check((await prompt()) === 'Open the door', 'at the door one is asked to open it', await prompt());
  await press();
  check((await home()).open, 'G opens it', await home());
  await walk(1500);
  at = await hero();
  check(at.inside && Math.abs(at.y - (await home()).level - HOME.floor) < 0.1, 'the hero walks in, onto the floor', { at, home: await home() });
  await walk(3000);
  at = await hero();
  check(at.inside, 'the back wall holds', at);
  for (const turn of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    await debug(page, `__a.view({ yaw: ${HOME.yaw + turn}, pitch: 0.2 })`);
    await page.waitForTimeout(350);
    const eye = await debug<number[]>(page, '__a.cameraState().position');
    const e = worldToHome(eye[0], eye[2]);
    check(Math.abs(e.x) < HOME.halfX - HOME.wall && Math.abs(e.z) < HOME.halfZ - HOME.wall && eye[1] < (await home()).level + HOME.ceiling, `the camera stays in the room, turned ${Math.round((turn * 180) / Math.PI)}°`, { e, y: eye[1] });
  }
  for (const spot of REST_SPOTS) {
    await place(spot.x, -0.9, 0);
    check((await prompt()) === spot.label, `there one is offered: ${spot.label}`, await prompt());
    await press();
    let h = await home();
    check(h.rest === spot.kind && h.settled === 1, `G: the hero is there (${spot.kind})`, h);
    await walk(700);
    h = await home();
    check(h.rest === null, 'a step gets them up again', h);
  }
  await place(HOME.door.x, 0.4, 0);
  // Out, and no further than the steps.
  await page.keyboard.down('KeyW');
  for (let i = 0; i < 40 && (await hero()).z < HOME.halfZ + 0.5; i++) await page.waitForTimeout(40);
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(300);
  at = await hero();
  check(!at.inside && at.z > HOME.halfZ, 'out by the door again', at);
  // The walk ends a step sooner or later, now and then 4 cm out of the door's reach: from the top step.
  await place(HOME.door.x, HOME.halfZ + 0.9, 0);
  await press();
  check(!(await home()).open, 'G shuts it behind them', { home: await home(), at: await hero(), prompt: await prompt() });
  check(errors.length === 0, 'no console errors', errors.slice(0, 3));
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
console.log(failed ? `${failed} failed` : 'home check passed');
process.exit(failed ? 1 : 0);
