/**
 * Headless itch.io downloader for free / name-your-price packs (#4).
 *
 *   npx tsx scripts/assets/itch-download.ts <itch page URL> <dest dir> [--pick "Standard"]
 *
 * Clicks "Download Now", then "No thanks, just take me to the downloads",
 * then the Download button of the file whose name matches --pick (or every
 * file), and saves each archive into <dest>. No account, no payment: only
 * use it for packs whose page says $0 / name-your-price and CC0.
 */
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, type Page } from '@playwright/test';

function arg(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function clickText(page: Page, patterns: RegExp[], timeout = 15_000): Promise<boolean> {
  for (const pattern of patterns) {
    const locator = page.getByText(pattern).first();
    try {
      await locator.waitFor({ state: 'visible', timeout });
      await locator.click();
      return true;
    } catch {
      /* try the next wording */
    }
  }
  return false;
}

async function main(): Promise<void> {
  const [url, dest] = process.argv.slice(2).filter((value, index, all) => !value.startsWith('--') && all[index - 1] !== '--pick');
  const pick = arg('--pick');
  if (!url || !dest) {
    console.error('usage: itch-download.ts <itch page URL> <dest dir> [--pick "file name part"]');
    process.exit(1);
  }
  await mkdir(dest, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  try {
    console.log(`itch: open ${url}`);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    const opened = await clickText(page, [/^\s*Download Now\s*$/i, /Download/i]);
    if (!opened) throw new Error('no "Download Now" button (paid-only pack, or the page changed)');
    // Free packs show a "pay what you want" sheet with a skip link.
    await clickText(page, [/No thanks, just take me to the downloads/i], 10_000);
    // The skip link navigates to a /download/ page; wait for it to settle.
    await page.waitForURL(/\/download\//, { timeout: 30_000 }).catch(() => undefined);
    await page.waitForLoadState('domcontentloaded');
    await page.waitForSelector('.upload, .download_btn, a.button.download_btn', { timeout: 30_000 });

    const uploads = page.locator('.upload');
    // Some uploads have no `.name` element (e.g. a bare file row), so read
    // every row's label in one pass instead of waiting on each locator.
    const names = await uploads.evaluateAll((rows) =>
      rows.map((row) => (row.querySelector('.upload_name .name, .name')?.textContent ?? row.textContent ?? '').trim()),
    );
    const files = names.map((name, index) => ({ name, index }));
    console.log(`itch: files ${files.map((file) => file.name).join(' | ') || '(none found)'}`);
    const chosen = pick ? files.filter((file) => file.name.toLowerCase().includes(pick.toLowerCase())) : files;
    if (chosen.length === 0) throw new Error(`no file matches "${pick}"`);

    for (const file of chosen) {
      const button = uploads.nth(file.index).locator('.download_btn, a.button').first();
      const [download] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), button.click()]);
      const name = download.suggestedFilename();
      const path = join(dest, name);
      await download.saveAs(path);
      console.log(`itch: saved ${path}`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(`itch: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
