/**
 * The weather (#139), played with fixed steps (production preview, about 25 s):
 *  - a session begins dry and draws nothing of it; the first shower comes when its seed says, builds up and wets the world
 *  - out in the open rain falls and the open rain bed is heard; under a roof of Emberwick nothing falls and the roof is louder
 *  - most of its folk wait under a roof, somebody stays out
 *  - no weather on the Steppe's snow, in the Training Grounds and while the Warden is up; the setting "always dry" ends it
 *
 *   npm run weather:check    (WEATHER_PORT=4194, SMOKE_URL for a preview that is up)
 */
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { showerIn } from '../src/world/weather';

interface State {
  amount: number;
  wet: number;
  here: number;
  drawn: boolean;
  top: number | null;
  cover: { roof: number };
}
const SEED = 5;
const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.WEATHER_PORT ?? 4194));
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
const errors = captureErrors(page);
let failed = 0;
const check = (ok: boolean, text: string, detail: unknown = ''): void => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}${ok ? '' : ` — ${JSON.stringify(detail)}`}`);
};
const state = (): Promise<State> => debug<State>(page, '__a.weather.state()');
const step = (n: number): Promise<unknown> => debug(page, `(async () => { await __a.step(${n}, { render: false }); })()`);
/** Beds follow on the audio clock, in real time. */
const beds = async (want: (open: Record<string, number>) => boolean): Promise<Record<string, number>> => {
  let open: Record<string, number> = {};
  for (let i = 0; i < 30; i++) {
    await step(15);
    await page.waitForTimeout(250);
    open = (await debug<Record<string, number> | undefined>(page, '__a.mood.state().sound.open')) ?? {};
    if (want(open)) break;
  }
  return open;
};
try {
  await openGame(page, process.env.SMOKE_URL ?? preview!.url, `play=1&sandbox=1&seed=${SEED}&debug=1&quality=low`);
  await waitForPlaying(page, { timeout: 90_000 });
  await page.mouse.click(400, 225);
  await debug(page, "(() => { __a.audio.init(); __a.pause(); __a.settings.set('graphics.weather', 'flow'); __a.teleport(660, 195); })()");
  await step(30);
  let s = await state();
  check(s.amount === 0 && s.wet === 0 && !s.drawn, 'a session begins dry, and dry nothing is drawn', s);

  await debug(page, `__a.weather.seek(${showerIn(SEED, 0)!.from - 1})`);
  await step(60 * 12);
  s = await state();
  check(s.amount > 0.02 && s.amount < 0.6 && s.drawn, 'the shower builds up', s);
  await step(60 * 40);
  s = await state();
  check(s.amount > 0.4 && s.wet > 0.95 && s.here === s.amount, 'it rains in Emberwick and everything is wet', s);
  let open = await beds((o) => o.rain > 0.15 && o.rain > (o.rainroof ?? 0));
  check(open.rain > 0.15 && open.rain > (open.rainroof ?? 0) && s.cover.roof < 0.2, 'in the open one hears the open rain', { open, cover: s.cover });

  // Any spot in the village with a roof well over it: over all nine cells that count as overhead (1.2 m each way), not at its eave.
  const roof = await debug<{ x: number; z: number } | null>(page, `(() => {
    for (let r = 2; r < 34; r += 0.7) for (let a = 0; a < 40; a++) {
      const x = 660 + Math.sin(a / 40 * 6.283) * r, z = 195 + Math.cos(a / 40 * 6.283) * r, y = __a.terrain.heightAt(x, z);
      const all = [[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2], [1.2, 1.2], [-1.2, 1.2], [1.2, -1.2], [-1.2, -1.2]].every(([i, j]) => { const up = __a.physics.raycast({ x: x + i, y: y + 0.7, z: z + j }, { x: 0, y: 1, z: 0 }, 9); return up && up[1] - y > 2.1; });
      if (all) return { x, z };
    }
    return null;
  })()`);
  check(roof !== null, `there is a roof to stand under${roof ? ` (${roof.x.toFixed(1)}, ${roof.z.toFixed(1)})` : ''}`);
  if (roof) {
    await debug(page, `__a.teleport(${roof.x}, ${roof.z})`);
    // What is overhead eases in over some two seconds.
    await step(180);
    open = await beds((o) => o.rainroof > o.rain);
    s = await state();
    const y = await debug<number>(page, '__a.state().player.pos.y');
    check(s.cover.roof > 0.6 && s.top !== null && s.top > y + 1.5, 'under it nothing falls on the hero', { s, y });
    check(open.rainroof > open.rain, 'and the roof is louder than the open rain', open);
  }

  // The folk go where it is dry, and what is over them is a roof. In Lastlight: no Hollow there to run from.
  await debug(page, '__a.teleport(-18, 454)');
  await step(60 * 35);
  const folk = await debug<{ dry: number; covered: number; all: number }>(page, `(() => { const all = __a.village.townsfolk(), dry = all.filter((v) => v.mode === 'dry'); const covered = dry.filter((v) => { const y = __a.terrain.heightAt(v.x, v.z); return !!__a.physics.raycast({ x: v.x, y: y + 0.6, z: v.z }, { x: 0, y: 1, z: 0 }, 8); }); return { dry: dry.length, covered: covered.length, all: all.length }; })()`);
  check(folk.dry >= 4 && folk.covered === folk.dry && folk.dry < folk.all, `most of the folk of Lastlight wait under a roof (${folk.dry} of ${folk.all})`, folk);

  await debug(page, '__a.teleport(743, -722)');
  await step(60);
  s = await state();
  check(s.here < 0.01 && s.amount > 0.4 && !s.drawn, 'no rain on the snow of the Steppe', s);

  await debug(page, "(() => { __a.teleport(20, 60); __a.weather.set(1); })()");
  await step(60);
  check((await state()).here > 0.9, 'it rains in the valley');
  await debug(page, "(() => { __a.settings.set('graphics.weather', 'dry'); __a.weather.set(null); })()");
  await step(60 * 32);
  s = await state();
  check(s.amount === 0 && s.wet > 0.5 && s.drawn, '"always dry" ends it, and it drips on', s);
  await debug(page, "__a.settings.set('graphics.weather', 'rain')");
  await step(60 * 32);
  check((await state()).amount > 0.8, '"rain" brings it back');
  await debug(page, '__a.boss.begin()');
  await step(60 * 8);
  s = await state();
  check(s.amount === 0 && s.here === 0, 'the Warden wants no weather', s);
  await openGame(page, process.env.SMOKE_URL ?? preview!.url, `play=1&training=1&seed=${SEED}&debug=1&mute=1&quality=low`);
  await waitForPlaying(page, { timeout: 90_000 });
  await debug(page, "(() => { __a.pause(); __a.settings.set('graphics.weather', 'rain'); })()");
  await step(60 * 5);
  s = await state();
  check(s.amount === 0 && !s.drawn, 'nor do the Training Grounds', s);
  check(errors.length === 0, `no console errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
console.log(failed ? `WEATHER FAIL (${failed})` : 'WEATHER OK');
process.exit(failed ? 1 : 0);
