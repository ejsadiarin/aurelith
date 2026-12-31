/**
 * #217: writes down which height tiles the boot asks for (`src/world/terrain/bootTiles.json`), and which the kingdom wants
 * behind the title (`kingdomTiles.json`, #274), so other threads can work them out ahead. Run after the land or what stands on it has changed: `npm run build`, then
 *   npx tsx scripts/boot-tiles.ts
 * An old list does no harm: what is missing is worked out during the boot, as slow as before.
 */
import { writeFileSync } from 'node:fs';
import { closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const DIR = 'src/world/terrain';

async function main(): Promise<void> {
  const preview = await startPreview(4398);
  const browser = await launchChromium(false);
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await openGame(page, preview.url, 'debug=1&mute=1');
    await page.waitForFunction(() => Boolean((window as unknown as { __aurelith?: unknown }).__aurelith), undefined, { timeout: 60_000 });
    const tiles = await debug<number[]>(page, '__a.terrain.tiles()');
    writeFileSync(`${DIR}/bootTiles.json`, `${JSON.stringify(tiles)}\n`);
    // Whoever is dropped straight into the game waits for the kingdom too.
    await openGame(page, preview.url, 'play=1&debug=1&mute=1');
    await waitForPlaying(page, { timeout: 60_000 });
    const first = new Set(tiles);
    const later = (await debug<number[]>(page, '__a.terrain.tiles()')).filter((key) => !first.has(key));
    writeFileSync(`${DIR}/kingdomTiles.json`, `${JSON.stringify(later)}\n`);
    console.log(`${tiles.length} tiles for the boot, ${later.length} for the kingdom → ${DIR}`);
  } finally {
    await closeBrowser(browser);
    await preview.stop();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
