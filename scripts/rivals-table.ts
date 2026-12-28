/**
 * What every skill is worth between two heroes: each playstyle against two others, as the player's scripted self and as the rival.
 * Per skill: casts, hits, damage a cast and the seconds a cast holds the other one; per style: duels won.
 *   TABLE_STYLES=infinite,blade-palm TABLE_AGAINST=thunder,plain TABLE_SEEDS=1,2 SMOKE_URL=… npx tsx scripts/rivals-table.ts
 * One browser; split the styles over two runs. Prints a line `TABLE {…}` per duel for `.logs`.
 */
import { PAIRS, PLAYSTYLES } from '../src/training/presets';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { RIVALS } from './lib/rivalPilots';

const list = (name: string, or: string[]): string[] => process.env[name]?.split(',') ?? or;
const styles = list('TABLE_STYLES', [...PLAYSTYLES, ...PAIRS].map((s) => s.id));
const against = list('TABLE_AGAINST', ['thunder', 'plain']);
const seeds = list('TABLE_SEEDS', ['1', '2']).map(Number);
const level = process.env.TABLE_LEVEL ?? 'middle';

const preview = process.env.SMOKE_URL ? null : await startPreview();
const browser = await launchChromium();
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const errors = captureErrors(page);
  const d = <T,>(js: string): Promise<T> => debug<T>(page, js);
  await openGame(page, process.env.SMOKE_URL ?? preview!.url, 'play=1&training=1&seed=1&debug=1&mute=1&quality=low');
  await waitForPlaying(page);
  await d('(() => { __a.training.panel(false); __a.pause(); })()');
  for (const style of styles) {
    for (const other of against) {
      if (other === style) continue;
      for (const seed of seeds) {
        // Even seeds: the style in the player's hands, odd ones: the rival's.
        const mine = seed % 2 === 0;
        await d(`(() => { __a.setSeed(${seed * 101}); __a.training.playstyle('${mine ? style : other}'); })()`);
        if (!(await d<boolean>(`__a.rival.start('${mine ? other : style}', '${level}')`))) throw new Error(`no duel: ${style}, ${other}`);
        await d('__a.rival.force({ idle: false })');
        await d('__a.step(105, { render: false })');
        await d(`__a.rival.pilot((${RIVALS.weave})(${seed}))`);
        type Duel = { phase: string; seconds: number; wins: { player: number; rival: number }; ledgers: Record<'player' | 'rival', unknown[]> };
        let s = await d<Duel>('__a.rival.state()');
        for (let i = 0; i < 80 && s.phase !== 'over'; i++) {
          await d('__a.step(360, { render: false })');
          s = await d<Duel>('__a.rival.state()');
        }
        const side = mine ? 'player' : 'rival';
        console.log(`TABLE ${JSON.stringify({ style, other, seed, as: side, won: s.wins[side] > s.wins[mine ? 'rival' : 'player'], seconds: Math.round(s.seconds), rows: s.ledgers[side] })}`);
      }
    }
  }
  if (errors.length) console.log(`page errors: ${errors[0].slice(0, 200)}`);
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
