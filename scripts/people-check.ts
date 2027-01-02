/**
 * Caldrath's people, played (#266): they come when one comes near; one walks up to somebody and talks with the keyboard; whoever
 * walks stops before the hero instead of through them; near and far drawings of a person never both show.
 * Usage: npm run people:check   (SMOKE_URL: a preview that is up)
 */
import { mkdirSync } from 'node:fs';
import { onAxis } from '../src/world/kingdom/plan';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

let failed = 0;
const check = (ok: boolean, text: string): void => {
  if (!ok) failed++;
  console.log(`${ok ? '  ✓' : '  ✗ FAIL'} ${text}`);
};
const preview = process.env.SMOKE_URL ? null : await startPreview();
const url = process.env.SMOKE_URL ?? preview!.url;
const browser = await launchChromium();
type State = { cadence: Record<string, number>; people: number; bodies: number; drawn: number[]; near: Array<{ who: string; x: number; z: number; far: number; moving: boolean; yaw: number }>; walker: { x: number; z: number; yaw: number } | null; dressing: Record<string, number> };
try {
  mkdirSync('.shots/people', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  const d = <T,>(js: string): Promise<T> => debug<T>(page, js);
  const step = (n: number): Promise<unknown> => d(`(async () => { for (let i = 0; i < ${n}; i++) await __a.step(1); })()`);
  const state = (): Promise<State | null> => d('__a.citizens()');
  await openGame(page, url, 'play=1&sandbox=1&seed=5&debug=1&mute=1&quality=low');
  await waitForPlaying(page, { timeout: 90_000 });
  check((await state()) === null, 'far from the kingdom nobody of it is loaded');
  const [mx, mz] = onAxis(330);
  await d(`(() => { __a.mood.hour(11); __a.teleport(${mx}, ${mz}); })()`);
  await page.waitForFunction(() => ((window as unknown as { __aurelith: { citizens(): State | null } }).__aurelith.citizens()?.dressing.woman2 ?? 0) > 0, undefined, { timeout: 25_000 });
  await d('__a.pause(true)');
  // Bodies are made one after another: a second or so until everybody near has theirs.
  await step(120);
  const s = (await state())!;
  check(s.bodies >= 3 && s.drawn[0] + s.drawn[1] > 12, `the market is full: ${s.bodies} near, ${s.drawn[0] + s.drawn[1]} farther off`);

  // Up to somebody who stands, and a word with them. Beside a dog the key pets the dog: then on to the next.
  const standing = s.near.filter((p) => !p.moving);
  let offered = '';
  for (const still of standing) {
    await d(`(() => { __a.teleport(${still.x + Math.sin(still.yaw) * 1.7}, ${still.z + Math.cos(still.yaw) * 1.7}); __a.view({ yaw: ${still.yaw}, pitch: 0.2 }); })()`);
    await step(20);
    offered = await d<string>("(() => { const q = document.querySelector('#interaction-prompt'); return q && !q.classList.contains('hidden') ? (document.querySelector('#interaction-text')?.textContent ?? '') : ''; })()");
    if (offered.startsWith('Talk')) break;
  }
  if (standing.length > 0) {
    check(offered.startsWith('Talk'), `somebody on the market can be spoken to: ${offered || 'no prompt'}`);
    await page.keyboard.press('KeyG');
    await step(50);
    const said = await d<string | null>(`(() => { const q = document.querySelector('#dialogue'); return q && !q.classList.contains('hidden') ? q.textContent.replace(/\\s+/g, ' ').trim() : null; })()`);
    check(!!said && said.length > 20, `talks: ${said}`);
    await page.screenshot({ path: '.shots/people/talk.jpg', type: 'jpeg', quality: 88 });
    await page.keyboard.press('Escape');
    await step(30);
  } else check(false, 'somebody stands on the market');

  // In the way of somebody who walks: on a ring street.
  let stopped = false;
  let nearest = Infinity;
  const [rx, rz] = onAxis(277, 70);
  await d(`__a.teleport(${rx}, ${rz})`);
  await step(30);
  for (let tries = 0; tries < 8 && !stopped; tries++) {
    const w = (await state())!.walker;
    if (!w) {
      await step(60);
      continue;
    }
    await d(`__a.teleport(${w.x + Math.sin(w.yaw) * 2.2}, ${w.z + Math.cos(w.yaw) * 2.2})`);
    const me = await d<{ x: number; z: number }>('(() => { const p = __a.state().player.pos; return { x: p.x, z: p.z }; })()');
    for (let i = 0; i < 12 && !stopped; i++) {
      await step(20);
      const by = (await state())!.near.map((p) => ({ ...p, gap: Math.hypot(p.x - me.x, p.z - me.z) })).sort((a, b) => a.gap - b.gap)[0];
      if (by && by.gap < 1.5 && !by.moving) {
        stopped = true;
        nearest = by.gap;
      }
    }
  }
  check(stopped && nearest > 0.5, `who walks stops before the hero (${nearest.toFixed(2)} m)`);
  console.log('  prepared in ms:', JSON.stringify((await state())!.dressing));
  // #283: a march once took 42 steps a minute: the feet slid over half the way. The knights of rank come last.
  await page.waitForFunction(() => 'ranked' in ((window as unknown as { __aurelith: { citizens(): State | null } }).__aurelith.citizens()?.cadence ?? {}), undefined, { timeout: 25_000 });
  const cadence = Object.entries((await state())!.cadence);
  check(cadence.every(([, n]) => n > 80 && n < 135), `feet keep up with the way: ${cadence.map(([who, n]) => `${who} ${n.toFixed(0)}`).join(', ')} steps a minute`);
  const real = errors.filter((e) => !String(e).includes('403'));
  check(real.length === 0, `no errors ${real.slice(0, 2).join(' ').slice(0, 900)}`);
} finally {
  await closeBrowser(browser);
  preview?.stop?.();
}
process.exit(failed ? 1 : 0);
