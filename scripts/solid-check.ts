/**
 * #231: the Training Grounds' "Unbreakable world". Every skill of every playstyle, and every Ultimate, is cast twice in
 * the middle of the floor: with the rule nothing may change (terrain edits, craters, props), without it something must.
 *   npm run solid:check   (SOLID_PART=1/2; SMOKE_URL for a preview that already runs)
 */
import { PAIRS, PLAYSTYLES } from '../src/training/presets';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const part = /^(\d)\/(\d)$/.exec(process.env.SOLID_PART ?? '');
const styles = [...PLAYSTYLES, ...PAIRS].filter((_, i) => !part || i % Number(part[2]) === Number(part[1]) - 1);
const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.SOLID_PORT ?? 4291));
const browser = await launchChromium();
let failed = false;
const check = (pass: boolean, line: string): void => {
  if (!pass) failed = true;
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${line}`);
};
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const errors = captureErrors(page);
  const d = <T,>(js: string): Promise<T> => debug<T>(page, js);
  await openGame(page, process.env.SMOKE_URL ?? preview!.url, 'play=1&training=1&seed=231&debug=1&mute=1&quality=low');
  await waitForPlaying(page);
  await d("(() => { __a.training.panel(false); __a.pause(); for (const r of ['noCooldowns', 'infiniteFocus', 'godMode']) __a.training.toggle(r, true); })()");
  // Loose rubble doesn't count: a wall of rock that a skill raised itself crumbles and is gone.
  const marks = (): Promise<string> => d("(() => { const { props, alive, craters } = __a.training.world(); return JSON.stringify({ edits: __a.terrain.edits().length, props, alive, craters }); })()");
  /** What the skills of these styles leave behind, by name. */
  const leaves = async (solid: boolean): Promise<string[]> => {
    await d(`(() => { __a.training.toggle('solidWorld', ${solid}); __a.training.reset(); })()`);
    const out: string[] = [];
    const seen = new Set<string>();
    for (const s of styles) {
      await d(`__a.training.playstyle('${s.id}')`);
      for (const art of [...s.skills, s.guard, s.ultimate]) {
        if (seen.has(art)) continue;
        seen.add(art);
        const before = await marks();
        const ultimate = art === s.ultimate;
        await d(`(async () => { __a.teleport(0, 20); __a.arts.face(Math.PI); await __a.step(6, { render: false }); ${ultimate ? `__a.ultimate.set('${art}'); __a.ultimate.fill(); __a.aim.cursor(0, 12); __a.ultimate.cast(); await __a.step(10, { render: false }); __a.ultimate.cast();` : `__a.cast('${art}', { target: { x: 0, z: 12 }, charge: 1 });`} await __a.step(${ultimate ? 420 : 170}, { render: false }); })()`);
        const after = await marks();
        if (after !== before) out.push(solid ? `${art} ${before} → ${after}` : art);
      }
    }
    return out;
  };
  const broken = await leaves(false);
  check(broken.length >= 5, `without the rule these leave marks: ${broken.join(', ')}`);
  await d("__a.training.toggle('solidWorld', true)");
  check((await d<number>('__a.terrain.edits().length')) === 0, 'switched on, the ground is whole again');
  const still = await leaves(true);
  check(still.length === 0, `with it nothing does${still.length ? `: ${still.join(', ')}` : ''}`);
  check(errors.length === 0, `no page errors ${errors[0]?.slice(0, 200) ?? ''}`);
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
console.log(failed ? 'SOLID FAIL' : 'SOLID PASS');
process.exit(failed ? 1 : 0);
