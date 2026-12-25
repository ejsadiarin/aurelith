/** Name shader programs that link after boot (#45): npx tsx scripts/late-programs.ts [arts…] (SMOKE_URL: a preview that is up) */
import { closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { wield } from './lib/wield';

const preview = process.env.SMOKE_URL ? null : await startPreview(4342);
const only = process.argv.slice(2);
const browser = await launchChromium(false);
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
try {
  await openGame(page, process.env.SMOKE_URL ?? preview!.url, 'play=1&sandbox=1&seed=1&debug=1&mute=1');
  await waitForPlaying(page, { timeout: 120_000 });
  let seen = new Set(await debug<string[]>(page, '__a.vfx.programs()'));
  console.log(`boot: ${seen.size} programs`);
  const arts = ['starfall', 'nova', 'beam', 'mend', 'zoltraak', 'purple', 'rasengan', 'cleave', 'thunder', 'cloister', 'moonfang', 'cannon', 'dawnbringer', 'chains', 'zolring', 'gravity', 'flashcut', 'stillwater', 'petal', 'reed', 'shieldrush', 'oath', 'sunder', 'rally', 'parry', 'mirror', 'tower', 'upheaval', 'boulder', 'faultline', 'stonebreaker', 'riptide', 'waterprison', 'rainfall', 'icespears', 'frostbreak', 'glacier', 'chainbolt', 'stormcloud', 'cyclone', 'updraft', 'wildfire'];
  for (const art of only.length ? only : [...arts, ...Array.from({ length: 11 }, (_, i) => i)]) {
    await wield(page, typeof art === 'number' ? 'breath' : art);
    await debug(page, typeof art === 'number' ? `__a.castTidal(${art})` : `__a.cast('${art}', { charge: 0.8, path: [{ x: -4, z: 2 }, { x: 4, z: 2 }] })`);
    await page.waitForTimeout(900);
    const now = await debug<string[]>(page, '__a.vfx.programs()');
    const late = now.filter((p) => !seen.has(p));
    if (late.length) console.log(`${art}: ${late.join(', ')}`);
    seen = new Set(now);
  }
} finally {
  await closeBrowser(browser);
  await preview?.stop();
}
process.exit(0);
