/**
 * Locomotion feel audit (#11 Part A).
 *
 * Drives the hero with real key events at a fixed 60 Hz step in the Training
 * Grounds and logs:
 *  - the start → run → stop velocity curve, with 10–90% rise and fall times
 *  - walk / jog / sprint top speeds
 *  - a 180° reversal at sprint: pivot frames and frames moving sideways
 *    relative to facing (must be ≤ 2)
 *  - jump phases: anticipation, airborne, landing squash
 *  - dash: lunge frames
 *
 *   npx tsx scripts/locomotion-metrics.ts            # builds nothing; previews dist/
 *   SMOKE_URL=http://localhost:5173 npx tsx scripts/locomotion-metrics.ts
 */
import { launchChromium, captureErrors, debug, openGame, startPreview, waitForPlaying } from './lib/harness';

interface Sample {
  speed: number;
  vx: number;
  vz: number;
  facing: number;
  gait: string;
  pivoting: boolean;
  airborne: boolean;
  jumpHeight: number;
  windup: number;
  squash: number;
  dashing: boolean;
}

const FPS = 60;

async function main(): Promise<void> {
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.LOCO_PORT ?? 4197));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = captureErrors(page);
  let failed = false;
  const fail = (message: string): void => {
    failed = true;
    console.log(`FAIL ${message}`);
  };

  try {
    await openGame(page, url, 'play=1&training=1&seed=5&debug=1&mute=1');
    await waitForPlaying(page);
    await debug(page, `(async () => { __a.teleport(0, 30); __a.pause(); await __a.step(10); })()`);

    /** Advance `frames` fixed steps, returning one locomotion sample per frame. */
    const record = (frames: number): Promise<Sample[]> =>
      debug<Sample[]>(
        page,
        `(async () => {
          const out = [];
          for (let i = 0; i < ${frames}; i++) {
            await __a.step(1);
            const l = __a.state().locomotion;
            out.push({ speed: l.speed, vx: l.vx, vz: l.vz, facing: l.facing, gait: l.gait, pivoting: l.pivoting,
              airborne: l.airborne, jumpHeight: l.jumpHeight, windup: l.windup, squash: l.squash, dashing: l.dashing });
          }
          return out;
        })()`,
      );

    // ---- start → run → stop ------------------------------------------------
    await page.keyboard.down('KeyW');
    const run = await record(45);
    await page.keyboard.up('KeyW');
    const stop = await record(25);
    const jog = Math.max(...run.map((s) => s.speed));
    const firstAt = (samples: Sample[], predicate: (s: Sample) => boolean): number =>
      samples.findIndex(predicate) / FPS;
    const rise = firstAt(run, (s) => s.speed >= jog * 0.9) - firstAt(run, (s) => s.speed >= jog * 0.1);
    const full = firstAt(run, (s) => s.speed >= jog - 1e-3);
    const fall = firstAt(stop, (s) => s.speed <= jog * 0.1) - firstAt(stop, (s) => s.speed <= jog * 0.9);
    const curve = [...run, ...stop].filter((_, i) => i % 3 === 0).map((s) => s.speed.toFixed(2));
    console.log(`velocity curve (every 3rd frame @60Hz): ${curve.join(' ')}`);
    console.log(
      `jog ${jog.toFixed(2)} m/s · 0→jog ${full.toFixed(3)} s · rise 10–90% ${rise.toFixed(3)} s · stop 90–10% ${fall.toFixed(3)} s`,
    );
    if (full < 0.15 || full > 0.25) fail(`0→jog ${full.toFixed(3)} s outside 0.15–0.25 s`);

    // ---- gaits -------------------------------------------------------------
    await page.keyboard.down('ControlLeft');
    await page.keyboard.down('KeyW');
    const walk = await record(40);
    await page.keyboard.up('ControlLeft');
    await page.keyboard.down('ShiftLeft');
    const sprint = await record(70);
    const walkTop = walk[walk.length - 1];
    const sprintTop = sprint[sprint.length - 1];
    console.log(
      `walk ${walkTop.speed.toFixed(2)} m/s (${walkTop.gait}) · sprint ${sprintTop.speed.toFixed(2)} m/s (${sprintTop.gait})`,
    );
    if (walkTop.gait !== 'walk') fail('Ctrl did not walk');
    if (sprintTop.gait !== 'sprint') fail('holding Shift did not sprint');

    // ---- 180° reversal at sprint ------------------------------------------
    await page.keyboard.up('KeyW');
    await page.keyboard.down('KeyS');
    const turn = await record(40);
    await page.keyboard.up('KeyS');
    await page.keyboard.up('ShiftLeft');
    const pivotFrames = turn.filter((s) => s.pivoting).length;
    let sideways = 0;
    for (const s of turn) {
      if (s.speed < 0.3) continue;
      const velHeading = Math.atan2(s.vx, s.vz);
      const delta = Math.abs(Math.atan2(Math.sin(velHeading - s.facing), Math.cos(velHeading - s.facing)));
      if (delta > 0.35) sideways += 1;
    }
    const settled = turn[turn.length - 1];
    console.log(
      `sprint reversal: pivot ${pivotFrames} frames (${((pivotFrames / FPS) * 1000).toFixed(0)} ms) · sideways frames ${sideways} · exit ${settled.speed.toFixed(2)} m/s ${settled.gait}`,
    );
    if (pivotFrames === 0) fail('no pivot on a 180° sprint reversal');
    if (sideways > 2) fail(`body moved sideways for ${sideways} frames`);
    await record(30);

    // ---- jump --------------------------------------------------------------
    await page.keyboard.down('Space');
    const jump = await record(70);
    await page.keyboard.up('Space');
    const windupFrames = jump.filter((s) => s.windup > 0).length;
    const apex = Math.max(...jump.map((s) => s.jumpHeight));
    const airFrames = jump.filter((s) => s.airborne).length;
    const squash = Math.max(...jump.map((s) => s.squash));
    console.log(
      `jump: anticipation ${windupFrames} frames · airborne ${airFrames} frames · apex ${apex.toFixed(2)} m · landing squash ${squash.toFixed(3)}`,
    );
    if (windupFrames === 0) fail('no jump anticipation');
    if (airFrames === 0) fail('never left the ground');
    // A tap (released after 3 frames) must jump lower than a hold.
    await page.keyboard.down('Space');
    const tapStart = await record(8);
    await page.keyboard.up('Space');
    const tap = [...tapStart, ...(await record(60))];
    const tapApex = Math.max(...tap.map((s) => s.jumpHeight));
    console.log(`variable height: tap apex ${tapApex.toFixed(2)} m vs hold ${apex.toFixed(2)} m`);
    if (!(tapApex < apex * 0.85)) fail('a short tap did not jump lower');

    // ---- dash --------------------------------------------------------------
    await page.keyboard.press('ShiftLeft');
    const dash = await record(20);
    const dashFrames = dash.filter((s) => s.dashing).length;
    console.log(`dash: ${dashFrames} frames lunging`);
    if (dashFrames === 0) fail('dash did not trigger');

    if (errors.length) {
      failed = true;
      console.log(`console errors: ${errors.join(' | ')}`);
    }
    console.log(failed ? 'LOCOMOTION FAIL' : 'LOCOMOTION PASS');
    if (failed) process.exitCode = 1;
  } finally {
    await browser.close();
    await preview?.stop();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
