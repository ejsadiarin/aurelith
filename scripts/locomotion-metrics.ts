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
 *  - #64 double jump: a second Space in the air rises again (higher apex), a
 *    third does nothing, it never takes flight, and it resets on landing
 *  - glide (#163): jump held in a fall sinks slowly, turns, keeps the double jump, and a plain held jump never glides
 *  - dash: lunge frames
 *  - foot slide per gait (#11 Part B): planted toe-ball drift per stance, ≤ 3 cm median
 *  - the same locked on (#48): strafing, backpedal and back-diagonal at a jog, facing the target
 *
 *   npx tsx scripts/locomotion-metrics.ts            # builds nothing; previews dist/
 *   SMOKE_URL=http://localhost:5173 npx tsx scripts/locomotion-metrics.ts
 */
import { launchChromium, closeBrowser, captureErrors, debug, openGame, startPreview, waitForPlaying } from './lib/harness';

interface Sample {
  speed: number;
  vx: number;
  vz: number;
  facing: number;
  gait: string;
  pivoting: boolean;
  airborne: boolean;
  jumpHeight: number;
  flying: boolean;
  gliding: boolean;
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
    await debug(page, `(async () => { __a.teleport(0, 30); __a.pause(); await __a.step(10, { render: false }); })()`);

    /** Advance `frames` fixed steps, returning one locomotion sample per frame. */
    const record = (frames: number): Promise<Sample[]> =>
      debug<Sample[]>(
        page,
        `(async () => {
          const out = [];
          for (let i = 0; i < ${frames}; i++) {
            await __a.step(1, { render: false });
            const l = __a.state().locomotion;
            out.push({ speed: l.speed, vx: l.vx, vz: l.vz, facing: l.facing, gait: l.gait, pivoting: l.pivoting,
              airborne: l.airborne, jumpHeight: l.jumpHeight, gliding: l.gliding, windup: l.windup, squash: l.squash, dashing: l.dashing, flying: l.flying });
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

    // ---- #64 double jump -----------------------------------------------------
    /** Separate upward pushes: frames where the height turns from falling/holding to rising. */
    const rises = (samples: Sample[]): number => {
      let count = 0;
      let rising = false;
      for (let i = 1; i < samples.length; i++) {
        const up = samples[i].jumpHeight > samples[i - 1].jumpHeight + 0.004;
        if (up && !rising) count++;
        rising = up;
      }
      return count;
    };
    const doubleJump = async (): Promise<Sample[]> => {
      await page.keyboard.down('Space');
      const a = await record(24);
      await page.keyboard.up('Space');
      const b = await record(2);
      await page.keyboard.down('Space');
      const c = await record(18);
      await page.keyboard.up('Space');
      const d = await record(4);
      await page.keyboard.press('Space'); // a third press: no more air jumps
      const e = await record(90);
      return [...a, ...b, ...c, ...d, ...e];
    };
    await record(20);
    const dj = await doubleJump();
    const djApex = Math.max(...dj.map((s) => s.jumpHeight));
    const djRises = rises(dj);
    const flew = dj.some((s) => s.flying);
    const landed = !dj[dj.length - 1].airborne;
    await record(20);
    const again = await doubleJump();
    const againRises = rises(again);
    console.log(`double jump: ${djRises} rises (third press ignored), apex ${djApex.toFixed(2)} m vs single ${apex.toFixed(2)} m, flew ${flew}, landed ${landed}; after landing ${againRises} rises again`);
    if (djRises !== 2) fail(`double jump: ${djRises} rises (want 2: jump + one air jump)`);
    if (!(djApex > apex * 1.25)) fail(`double jump apex ${djApex.toFixed(2)} m not above the single jump's ${apex.toFixed(2)} m`);
    if (flew) fail('a double jump took flight');
    if (!landed) fail('did not land after the double jump');
    if (againRises !== 2) fail(`after landing the double jump did not reset (${againRises} rises)`);

    // ---- #163 glide ------------------------------------------------------------
    /** Drop the hero from 24 m over the open ground: high enough to fall, glide and turn. */
    interface Air { y: number; x: number; z: number; vx: number; vz: number; gliding: boolean; airborne: boolean; flying: boolean }
    const air = (frames: number): Promise<Air[]> =>
      debug<Air[]>(page, `(async () => { const out = []; for (let i = 0; i < ${frames}; i++) { await __a.step(1, { render: false }); const s = __a.state(); const l = s.locomotion, p = s.player.pos; out.push({ y: p.y, x: p.x, z: p.z, vx: l.vx, vz: l.vz, gliding: l.gliding, airborne: l.airborne, flying: l.flying }); } return out; })()`);
    if (jump.some((s) => s.gliding)) fail('a plain held jump glided');
    await page.keyboard.press('KeyO');
    await page.keyboard.down('Space');
    await air(150);
    await page.keyboard.up('Space');
    await debug(page, '__a.verbs.drop()');
    const drop = await air(20);
    await page.keyboard.down('Space');
    await page.keyboard.down('KeyW');
    const caught = await air(60);
    const ahead = await air(60);
    const sink = (ahead[0].y - ahead[59].y) / (59 / FPS);
    const pace = Math.hypot(ahead[59].vx, ahead[59].vz);
    const climbs = ahead.some((s, i) => i > 0 && s.y > ahead[i - 1].y);
    const from0 = Math.atan2(ahead[59].vx, ahead[59].vz);
    await page.keyboard.up('KeyW');
    await page.keyboard.down('KeyD');
    const bend = await air(30);
    const turned = Math.abs(Math.atan2(Math.sin(Math.atan2(bend[29].vx, bend[29].vz) - from0), Math.cos(Math.atan2(bend[29].vx, bend[29].vz) - from0)));
    await page.keyboard.up('KeyD');
    await page.keyboard.up('Space');
    // The first press spent the double jump; hand it back to see one out of a glide.
    await debug(page, '__a.verbs.drop()');
    const let0 = await air(3);
    await page.keyboard.down('Space');
    const second = await air(12);
    const regained = await air(50);
    await page.keyboard.up('Space');
    const down = await air(240);
    console.log(
      `glide: falling ${((drop[18].y - drop[19].y) * FPS).toFixed(1)} m/s → sinks ${sink.toFixed(2)} m/s at ${pace.toFixed(1)} m/s ahead, turns ${((turned * 180) / Math.PI).toFixed(0)}° in 0.5 s, ` +
        `let go ${!let0[2].gliding}, double jump out of it +${(Math.max(...second.map((s) => s.y)) - let0[2].y).toFixed(2)} m, glides again ${regained[49].gliding}, landed ${!down[239].airborne}`,
    );
    if (!caught[30].gliding) fail('holding jump in a fall did not glide');
    if (sink < 1.6 || sink > 2.2) fail(`glide sinks ${sink.toFixed(2)} m/s (1.6–2.2)`);
    if (climbs) fail('a glide climbed');
    if (pace < 7 || pace > 9) fail(`glide speed ${pace.toFixed(1)} m/s (7–9)`);
    if (turned < 0.5 || turned > 1.3) fail(`glide turned ${turned.toFixed(2)} rad in 0.5 s (0.5–1.3)`);
    if (let0[2].gliding) fail('letting go did not end the glide');
    if (Math.max(...second.map((s) => s.y)) < let0[2].y + 0.4) fail('no double jump out of a glide');
    if (!regained[49].gliding) fail('the glide did not open again after the double jump');
    if (down[239].airborne || down[239].flying) fail('did not land after the glide');
    await debug(page, `(async () => { __a.teleport(0, 30); await __a.step(20, { render: false }); })()`);

    // ---- evade (#87) ---------------------------------------------------------
    await record(60);
    const where = (): Promise<{ x: number; z: number }> => debug(page, '__a.state().player.pos');
    const from = await where();
    await page.keyboard.press('ShiftLeft');
    const dash = await record(20);
    const dashFrames = dash.filter((s) => s.dashing).length;
    await record(40);
    const to = await where();
    const carried = Math.hypot(to.x - from.x, to.z - from.z);
    console.log(`evade: ${dashFrames} frames lunging, ${carried.toFixed(2)} m from a stand`);
    if (dashFrames === 0) fail('the evade did not trigger');
    if (carried < 3.35 || carried > 3.8) fail(`evade covered ${carried.toFixed(2)} m (3.4 m + the carry)`);
    // Double-tap is gone: two quick presses of a direction only walk.
    await record(40);
    let lunged = 0;
    for (const code of ['KeyW', 'KeyS']) {
      for (let i = 0; i < 2; i++) {
        await page.keyboard.down(code);
        lunged += (await record(3)).filter((s) => s.dashing).length;
        await page.keyboard.up(code);
        lunged += (await record(3)).filter((s) => s.dashing).length;
      }
    }
    console.log(`double-tap W, S: ${lunged} frames lunging`);
    if (lunged > 0) fail('a double-tap still dashes');

    // ---- foot slide (Part B) -------------------------------------------------
    // Per gait: settle 1 s, then 2 s of planted-foot drift from the skinned
    // rig's toe-ball bones. A stance is a run of frames with the toe-ball
    // within 3 cm of the ground (heel-strike roll excluded); drift is how far
    // the ball travels while planted.
    interface Feet {
      l: number[];
      r: number[];
      clearance: number[];
      ball: number[];
    }
    const recordFeet = (frames: number): Promise<Feet[]> =>
      debug<Feet[]>(
        page,
        `(async () => { const out = []; for (let i = 0; i < ${frames}; i++) { await __a.step(1, { render: false }); out.push(__a.state().hero.feet); } return out; })()`,
      );
    const gaitSlide = async (label: string, keys: string[], reset = true): Promise<void> => {
      if (reset) await debug(page, `(async () => { __a.teleport(0, 30); await __a.step(20, { render: false }); })()`);
      for (const key of keys) await page.keyboard.down(key);
      await recordFeet(60);
      const feet = await recordFeet(120);
      for (const key of [...keys].reverse()) await page.keyboard.up(key);
      await record(40);
      if (!feet[0]) {
        fail(`${label}: no hero feet in the debug state (skinned rig missing?)`);
        return;
      }
      const drifts: number[] = [];
      for (const side of [0, 1] as const) {
        let start = -1;
        for (let i = 0; i <= feet.length; i++) {
          const planted = i < feet.length && feet[i].ball[side] < 0.03;
          if (planted && start < 0) start = i;
          if (!planted && start >= 0) {
            if (i - start >= 3 && start > 0 && i < feet.length) {
              const a = side === 0 ? feet[start].l : feet[start].r;
              const b = side === 0 ? feet[i - 1].l : feet[i - 1].r;
              drifts.push(Math.hypot(b[0] - a[0], b[2] - a[2]));
            }
            start = -1;
          }
        }
      }
      drifts.sort((a, b) => a - b);
      const median = drifts[Math.floor(drifts.length / 2)] ?? NaN;
      const max = drifts[drifts.length - 1] ?? NaN;
      console.log(
        `foot slide ${label}: ${drifts.length} stances · median ${(median * 100).toFixed(1)} cm · max ${(max * 100).toFixed(1)} cm per stance`,
      );
      if (drifts.length === 0) fail(`${label}: no planted stances detected`);
      else if (median > 0.03) fail(`${label}: median foot drift ${(median * 100).toFixed(1)} cm > 3 cm`);
    };
    await gaitSlide('walk', ['ControlLeft', 'KeyW']);
    await gaitSlide('jog', ['KeyW']);
    await gaitSlide('sprint', ['KeyW', 'ShiftLeft']);

    // ---- locked strafing (#48) ----------------------------------------------
    // With the camera on the mark (#178, a setting) the hero circles and backs away at a
    // jog without skating, and keeps facing the target. Room behind: a wall reads as skating.
    await debug(page, "__a.settings.set('controls.cameraFollowsMark', true)");
    for (const [label, keys] of [
      ['strafe right (locked)', ['KeyD']],
      ['strafe left (locked)', ['KeyA']],
      ['backpedal (locked)', ['KeyS']],
      ['back-right (locked)', ['KeyS', 'KeyD']],
    ] as Array<[string, string[]]>) {
      const target = await debug<{ x: number; z: number }>(
        page,
        `(async () => {
          __a.verbs.unlock(); __a.training.clear(); __a.teleport(0, 18); await __a.step(20, { render: false });
          const p = __a.state().player.pos;
          const id = __a.training.spawn('sentinel', p.x, p.z - 8)[0];
          await __a.step(4, { render: false });
          __a.verbs.lock(id);
          return { x: p.x, z: p.z - 8 };
        })()`,
      );
      await gaitSlide(label, keys, false);
      for (const key of keys) await page.keyboard.down(key);
      await record(60);
      const view = await debug<{ x: number; z: number; facing: number }>(page, '(() => { const s = __a.state(); return { x: s.player.pos.x, z: s.player.pos.z, facing: s.locomotion.facing }; })()');
      for (const key of keys) await page.keyboard.up(key);
      const want = Math.atan2(target.x - view.x, target.z - view.z);
      const off = (Math.abs(Math.atan2(Math.sin(want - view.facing), Math.cos(want - view.facing))) * 180) / Math.PI;
      if (off > 8) fail(`${label}: facing ${off.toFixed(0)}° off the target`);
      await record(30);
    }
    await debug(page, "(__a.verbs.unlock(), __a.training.clear(), __a.settings.set('controls.cameraFollowsMark', false))");

    if (errors.length) {
      failed = true;
      console.log(`console errors: ${errors.join(' | ')}`);
    }
    console.log(failed ? 'LOCOMOTION FAIL' : 'LOCOMOTION PASS');
    if (failed) process.exitCode = 1;
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
