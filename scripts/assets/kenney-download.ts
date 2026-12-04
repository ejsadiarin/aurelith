/**
 * Headless Kenney downloader (#4).
 *
 *   npx tsx scripts/assets/kenney-download.ts <kenney.nl asset page> <dest dir>
 *
 * Kenney's archive link is a short-lived signed URL created by page script,
 * so plain curl gets `{"error":"forbidden"}`. This clicks the page's
 * download button (and "Continue without donating" if offered) and saves
 * the zip. Every Kenney asset is CC0.
 */
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

async function main(): Promise<void> {
  const [url, dest] = process.argv.slice(2).filter((value) => !value.startsWith('--'));
  if (!url || !dest) {
    console.error('usage: kenney-download.ts <kenney.nl asset page> <dest dir>');
    process.exit(1);
  }
  await mkdir(dest, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  try {
    console.log(`kenney: open ${url}`);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    const downloadPromise = page.waitForEvent('download', { timeout: 120_000 });
    // The exact "Download" button (#inline-download), not the All-in-1 upsell link.
    await page.locator('a.btn', { hasText: /^\s*Download\s*$/ }).first().click();
    // The donation sheet's skip link starts the signed download.
    const skip = page.getByText(/Continue without donating/i).first();
    await skip.waitFor({ state: 'visible', timeout: 15_000 });
    await skip.click();
    const download = await downloadPromise;
    const path = join(dest, download.suggestedFilename());
    await download.saveAs(path);
    console.log(`kenney: saved ${path}`);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(`kenney: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
