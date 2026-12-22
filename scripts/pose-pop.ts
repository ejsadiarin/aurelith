/**
 * Pose-pop audit (#12, #76): spam the basic attack for 5 s at a fixed 60 Hz
 * step in the hero lab, per class, and look at every joint in hero space
 * outside the strike (60 ms before the release marker to the end of the active
 * window, where a snap is the point):
 *  - turn: degrees per frame. Moving fast is fine, so this only catches a joint
 *    that jumps.
 *  - pop: how much that turn changes from one frame to the next. A cut or a
 *    bad blend is one large change; inertial blending spreads it.
 *
 *   npm run dev            # in another shell (serves hero-lab.html)
 *   npx tsx scripts/pose-pop.ts [--url http://127.0.0.1:5173] [--class mage] [--interval 0.4] [--rig classic]
 */
import { chromium } from '@playwright/test';

/** What the blending holds with room to spare; the turn limit was 25 with cross-fades, for the mage only (#12). */
const LIMIT = { turn: 23, pop: 18 };

function arg(flag: string, fallback: string): string {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

async function main(): Promise<void> {
  const base = arg('--url', 'http://127.0.0.1:5173');
  const only = arg('--class', '');
  const interval = Number(arg('--interval', '0.4'));
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  let failed = false;
  try {
    for (const classId of only ? [only] : ['mage', 'warrior', 'ranger']) {
      const page = await browser.newPage({ viewport: { width: 320, height: 240 } });
      await page.goto(`${base}/hero-lab.html?hero=seraphine&class=${classId}${arg('--rig', '') === 'classic' ? '&rig=classic' : ''}`);
      await page.waitForFunction(() => (window as unknown as { __lab?: { ready: boolean } }).__lab?.ready === true, null, { timeout: 180_000 });
      const result = await page.evaluate(
        ({ interval }) => {
          type Lab = {
            step: (s: number) => void;
            perform: (id: string) => void;
            poseDelta: () => { degrees: number; bone: string };
            stats: () => { anim: Array<{ action?: { phase: string; time: number } }> };
            releases: Array<{ id: string; at: number }>;
          };
          const lab = (window as unknown as { __lab: Lab }).__lab;
          lab.step(0.5);
          lab.poseDelta();
          const frames = 5 * 60;
          const log: Array<{ turn: number; bone: string; phase: string; time: number }> = [];
          let next = 0;
          for (let f = 0; f < frames; f++) {
            if (f / 60 >= next) {
              lab.perform('basic');
              next += interval;
            }
            lab.step(1 / 60);
            const delta = lab.poseDelta();
            const action = lab.stats().anim[0]?.action;
            log.push({ turn: delta.degrees, bone: delta.bone, phase: action?.phase ?? 'done', time: action?.time ?? 0 });
          }
          return log;
        },
        { interval },
      );
      await page.close();
      // The strike: active frames, the 60 ms whip before them, and the frame that stops it.
      const strike = result.map((s) => s.phase === 'active');
      for (let f = 0; f < result.length; f++) {
        if (result[f].phase !== 'active' || (f > 0 && result[f - 1].phase === 'active')) continue;
        for (let k = 1; k <= 4; k++) if (f - k >= 0) strike[f - k] = true;
      }
      let turn = 0;
      let pop = 0;
      let turnAt = '';
      let popAt = '';
      let inside = 0;
      result.forEach((s, f) => {
        const where = `${s.bone}, ${s.phase} t=${s.time.toFixed(3)} frame ${f}`;
        if (strike[f]) inside = Math.max(inside, s.turn);
        else {
          if (s.turn > turn) {
            turn = s.turn;
            turnAt = where;
          }
          if (f > 0 && !strike[f - 1] && Math.abs(s.turn - result[f - 1].turn) > pop) {
            pop = Math.abs(s.turn - result[f - 1].turn);
            popAt = where;
          }
        }
      });
      console.log(
        `pose-pop ${classId}: ${Math.ceil(5 / interval)} attacks in 5 s · outside the strike: turn ${turn.toFixed(1)}°/frame (${turnAt}), change ${pop.toFixed(1)}° (${popAt}) · inside ${inside.toFixed(1)}°`,
      );
      if (turn >= LIMIT.turn || pop >= LIMIT.pop) failed = true;
    }
  } finally {
    await browser.close();
  }
  console.log(failed ? `POSE-POP FAIL (limits: turn ${LIMIT.turn}°, change ${LIMIT.pop}°)` : 'POSE-POP PASS');
  if (failed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
