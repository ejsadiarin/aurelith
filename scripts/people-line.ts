/**
 * Caldrath's people side by side (#277), before the great market: npx tsx scripts/people-line.ts → .shots/people/line-*.jpg
 * SMOKE_URL= a server that runs · HOUR=20 · ONLY=ranks,folk,back,far
 */
import { mkdirSync } from 'node:fs';
import { KINGDOM, onAxis } from '../src/world/kingdom/plan';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';

const SETS: Record<string, { who: string[]; turn?: number; from?: number }> = {
  ranks: { who: ['guard', 'grey', 'blue', 'purple', 'red', 'black'] },
  folk: { who: ['rover', 'roverf', 'pupil', 'pupilf', 'noble', 'noblef', 'knight'] },
  back: { who: ['rover', 'roverf', 'grey', 'purple', 'guard'], turn: Math.PI },
  far: { who: ['guard', 'grey', 'blue', 'purple', 'red', 'black', 'rover', 'roverf', 'pupil', 'noble', 'man'], from: 13 },
};
const only = process.env.ONLY?.split(',');
const browser = await launchChromium(false);
try {
  mkdirSync('.shots/people', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1600, height: 760 } });
  const errors = captureErrors(page);
  await openGame(page, process.env.SMOKE_URL!, 'play=1&sandbox=1&seed=5&debug=1&mute=1&quality=high');
  await waitForPlaying(page, { timeout: 120_000 });
  await page.addStyleTag({ content: 'body > *:not(#game-root), #game-root > *:not(canvas) { visibility: hidden !important; }' });
  const [hx, hz] = onAxis(352, 12);
  await debug(page, `(() => { __a.mood.hour(${Number(process.env.HOUR ?? 11)}); __a.teleport(${hx}, ${hz}); })()`);
  await page.waitForFunction(() => ((window as unknown as { __aurelith: { citizens(): { dressing: Record<string, number> } | null } }).__aurelith.citizens()?.dressing.roverf ?? 0) > 0, undefined, { timeout: 60_000 });
  const [cx, cz] = onAxis(0);
  const [ox, oz] = onAxis(1).map((v, i) => v - [cx, cz][i]);
  const y = KINGDOM.capital.level;
  for (const [name, { who, turn = 0, from = 5.2 }] of Object.entries(SETS)) {
    if (only && !only.includes(name)) continue;
    const yaw = Math.atan2(ox, oz);
    const half = ((who.length - 1) * 1.15) / 2;
    const [mx, mz] = onAxis(346);
    // The row stands across the axis and looks out of the city; with `turn` it shows its back.
    const s = turn ? -1 : 1;
    await debug(page, `__a.citizens([${mx - Math.cos(yaw) * half * s}, ${mz + Math.sin(yaw) * half * s}, ${yaw + turn}, ${JSON.stringify(who)}])`);
    await debug(page, `__a.camera({ x: ${mx + ox * from}, y: ${y + 1.6}, z: ${mz + oz * from} }, { x: ${mx}, y: ${y + 1.05}, z: ${mz} })`);
    await page.waitForTimeout(1600);
    await page.screenshot({ path: `.shots/people/line-${name}.jpg`, type: 'jpeg', quality: 90 });
  }
  console.log('dressed in ms:', await debug(page, 'JSON.stringify(__a.citizens().dressing)'), errors.filter((e) => !String(e).includes('403')).slice(0, 2).join(' ').slice(0, 500));
} finally {
  await closeBrowser(browser);
}
process.exit(0);
