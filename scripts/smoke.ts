/**
 * Headless smoke test (#2).
 *
 * Boots a production preview, enters the sandbox, casts every spell and tidal
 * form through the debug API, fails on console errors and prints a perf summary.
 * SMOKE_URL can point at an already-running server (e.g. the tailnet deploy).
 */
import { launchChromium, captureErrors, openGame, startPreview, waitForPlaying } from './lib/harness';

const SPELLS = [
  'bolt',
  'starfall',
  'nova',
  'beam',
  'mend',
  'step',
  'zoltraak',
  'purple',
  'rasengan',
  'breath',
  'cleave',
  'thunder',
  'ward',
] as const;

async function main(): Promise<void> {
  const preview = await startPreview(Number(process.env.SMOKE_PORT ?? 4199));
  const browser = await launchChromium(true);
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = captureErrors(page);
  let failed = false;

  try {
    // Production without ?debug=1 must not expose the API. Check this first so
    // only one WebGL game page is alive at a time (software GL is expensive).
    const clean = await browser.newPage({ viewport: { width: 640, height: 360 } });
    await clean.goto(`${preview.url}?play=1`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await clean.waitForTimeout(2000);
    const exposed = await clean.evaluate(
      () => typeof (window as unknown as { __aurelith?: unknown }).__aurelith !== 'undefined',
    );
    await clean.close();
    if (exposed) throw new Error('production build without ?debug=1 exposed window.__aurelith');
    p('production without ?debug=1: API not exposed');

    await openGame(page, preview.url, 'play=1&sandbox=1&seed=1&debug=1&mute=1');
    await waitForPlaying(page);

    const initial = await page.evaluate(() => {
      const api = (window as unknown as { __aurelith: { state: () => unknown } }).__aurelith;
      return api.state() as {
        player: { pos: { x: number; z: number } } | null;
        seed: number;
      };
    });
    if (!initial.player) throw new Error('debug state has no player after start');
    if (initial.seed !== 1) throw new Error(`expected seed 1, got ${initial.seed}`);

    // A target for bolts and aimed arts.
    await page.evaluate(() => {
      const api = (window as unknown as { __aurelith: Record<string, (...args: unknown[]) => unknown> })
        .__aurelith;
      const state = api.state() as { player: { pos: { x: number; z: number } } };
      api.teleport(state.player.pos.x, state.player.pos.z + 1);
      api.spawnEnemy('wisp', state.player.pos.x + 2, state.player.pos.z + 2);
    });
    await page.waitForTimeout(400);

    const castKinds: string[] = [];
    for (const spell of SPELLS) {
      const ok = await page.evaluate((id) => {
        const api = (window as unknown as {
          __aurelith: {
            state: () => { player: { pos: { x: number; z: number } } };
            cast: (spell: string, options: unknown) => boolean;
          };
        }).__aurelith;
        const p = api.state().player.pos;
        return api.cast(id, {
          target: { x: p.x + 7, z: p.z + 3 },
          charge: 0.8,
        });
      }, spell);
      castKinds.push(`${spell}:${ok}`);
      if (!ok) failed = true;
      if (spell === 'breath') {
        for (let i = 0; i < 11; i += 1) {
          const tidal = await page.evaluate((index) => {
            const api = (window as unknown as {
              __aurelith: { castTidal: (i: number) => boolean };
            }).__aurelith;
            return api.castTidal(index);
          }, i);
          castKinds.push(`tidal${i}:${tidal}`);
          if (!tidal) failed = true;
          await page.waitForTimeout(90);
        }
        // Leave the stance again.
        await page.evaluate(() => {
          const api = (window as unknown as { __aurelith: { cast: (s: string) => boolean } })
            .__aurelith;
          api.cast('breath');
        });
      }
      await page.waitForTimeout(140);
    }

    const finalState = await page.evaluate(() => {
      const api = (window as unknown as {
        __aurelith: { state: () => { mode: string; enemies: unknown[]; player: unknown } };
      }).__aurelith;
      return api.state();
    });
    p(`cast results: ${castKinds.join(' ')}`);
    if (finalState.mode !== 'playing') throw new Error(`ended in mode ${finalState.mode}`);
    if (!finalState.player) throw new Error('lost the player during the run');

    const perf = await page.evaluate(() => {
      const api = (window as unknown as {
        __aurelith: { perf: () => Record<string, number> };
      }).__aurelith;
      return api.perf();
    });
    p(
      `perf (software GL): ${Number(perf.fps).toFixed(1)} fps · p50 ${Number(perf.p50).toFixed(1)} ms · p95 ${Number(perf.p95).toFixed(1)} ms · draw ${perf.drawCalls} · tri ${perf.triangles}`,
    );

    // Production without ?debug=1 must not expose the API.
    if (errors.length > 0) {
      failed = true;
      p(`console errors (${errors.length}):`);
      for (const error of errors) p(`  - ${error}`);
    }
    if (failed) process.exitCode = 1;
    else p('SMOKE PASS');
  } finally {
    await browser.close();
    await preview.stop();
  }
}

function p(message: string): void {
  console.log(message);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
