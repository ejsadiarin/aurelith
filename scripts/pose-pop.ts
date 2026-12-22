/**
 * Pose-pop audit (#12): spam Starbolt at its max rate for 5 s at a fixed
 * 60 Hz step in the hero lab, and assert that no bone turns more than 25° in
 * one frame outside the strike's active window (where a snap is the point).
 *
 *   npm run dev            # in another shell (serves hero-lab.html)
 *   npx tsx scripts/pose-pop.ts [--url http://127.0.0.1:5173] [--class mage] [--interval 0.4] [--rig vrm]
 */
import { chromium } from '@playwright/test';

function arg(flag: string, fallback: string): string {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

async function main(): Promise<void> {
  const base = arg('--url', 'http://127.0.0.1:5173');
  const classId = arg('--class', 'mage');
  const interval = Number(arg('--interval', '0.4'));
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 320, height: 240 } });
  await page.goto(`${base}/hero-lab.html?hero=seraphine&class=${classId}${arg('--rig', '') === 'vrm' ? '&rig=vrm' : ''}`);
  await page.waitForFunction(() => (window as unknown as { __lab?: { ready: boolean } }).__lab?.ready === true, null, { timeout: 180_000 });
  const result = await page.evaluate(
    ({ interval }) => {
      type Lab = {
        step: (s: number) => void;
        perform: (id: string) => void;
        poseDelta: () => { degrees: number; bone: string };
        stats: () => { anim: Array<{ action?: { phase: string; time: number } }> };
      };
      const lab = (window as unknown as { __lab: Lab }).__lab;
      lab.step(0.5);
      lab.poseDelta();
      let worstOutside = 0;
      let worstInside = 0;
      let worstBone = '';
      let worstWhen = '';
      let next = 0;
      const frames = 5 * 60;
      for (let f = 0; f < frames; f++) {
        if (f / 60 >= next) {
          lab.perform('basic');
          next += interval;
        }
        lab.step(1 / 60);
        const delta = lab.poseDelta();
        const action = lab.stats().anim[0]?.action;
        const phase = action?.phase ?? 'done';
        if (phase === 'active') worstInside = Math.max(worstInside, delta.degrees);
        else if (delta.degrees > worstOutside) {
          worstOutside = delta.degrees;
          worstBone = delta.bone;
          worstWhen = `${phase} t=${(action?.time ?? 0).toFixed(3)} frame ${f}`;
        }
      }
      return { worstOutside, worstInside, worstBone, worstWhen, casts: Math.ceil(5 / interval) };
    },
    { interval },
  );
  await browser.close();
  console.log(
    `pose-pop: ${result.casts} Starbolts in 5 s (${classId}) · max per-frame bone turn outside active ${result.worstOutside.toFixed(1)}° (${result.worstBone}, ${result.worstWhen}) · inside active ${result.worstInside.toFixed(1)}°`,
  );
  if (result.worstOutside >= 25) {
    console.log('POSE-POP FAIL');
    process.exitCode = 1;
  } else console.log('POSE-POP PASS');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
