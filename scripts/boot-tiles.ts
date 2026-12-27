/**
 * #217: writes down which height tiles the boot asks for (`src/world/terrain/bootTiles.json`), so other threads can
 * work them out ahead. Run after the land or what stands on it has changed: `npm run build`, then
 *   npx tsx scripts/boot-tiles.ts
 * An old list does no harm: what is missing is worked out during the boot, as slow as before.
 */
import { writeFileSync } from 'node:fs';
import { closeBrowser, debug, launchChromium, openGame, startPreview } from './lib/harness';

const FILE = 'src/world/terrain/bootTiles.json';

async function main(): Promise<void> {
  const preview = await startPreview(4398);
  const browser = await launchChromium(false);
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await openGame(page, preview.url, 'debug=1&mute=1');
    await page.waitForFunction(() => Boolean((window as unknown as { __aurelith?: unknown }).__aurelith), undefined, { timeout: 60_000 });
    const tiles = await debug<number[]>(page, '__a.terrain.tiles()');
    writeFileSync(FILE, `${JSON.stringify(tiles)}\n`);
    console.log(`${tiles.length} tiles → ${FILE}`);
  } finally {
    await closeBrowser(browser);
    await preview.stop();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
