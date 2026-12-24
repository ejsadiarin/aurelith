/**
 * HUD editor check (#151), production preview, sandbox, real mouse and keys:
 *  - Settings → Interface → Edit HUD closes the sheet and frames every part
 *  - at 1280×720, 1440×900 and 1920×1080 dragging each part's corner makes that part
 *    bigger or smaller, the frame stays round it, and no part leaves the screen
 *  - the Whole HUD slider scales everything; keys don't reach the game; Esc leaves
 *  - the sizes survive a reload; Reset sizes brings back the default
 *
 *   npm run hud:editor    (HUD_EDITOR_PORT=4194, SMOKE_URL to test a deploy)
 */
import { mkdirSync } from 'node:fs';
import type { Browser } from '@playwright/test';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const OUT = '.shots/hud-editor';
const PARTS = { bar: '.hotbar-wrap', map: '.side-left', vitals: '#hud-vitals', objective: '.objective-card', buttons: '.utility-rail', target: '#target-ui' } as const;
type Part = keyof typeof PARTS;
const GROW: Record<Part, [number, number]> = { bar: [1, -1], map: [-1, 1], vitals: [1, 1], objective: [-1, 1], buttons: [-1, 1], target: [1, 1] };

let failed = false;
const check = (cond: boolean, m: string, detail = ''): void => {
  if (!cond) failed = true;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${m}${detail && !cond ? ` — ${detail}` : ''}`);
};

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A player of their own (separate storage), with the mouse and the editor at hand. */
async function player(browser: Browser, url: string, width: number, height: number) {
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
  page.setDefaultTimeout(60_000);
  const errors = captureErrors(page);
  const boot = async (): Promise<void> => {
    await openGame(page, url, 'play=1&sandbox=1&seed=1&debug=1&mute=1&quality=low');
    await waitForPlaying(page, { timeout: 90_000 });
    await page.addStyleTag({ content: '#aurelith-perf { display: none !important; }' });
    await page.waitForTimeout(900);
    // Only the HUD matters here: a still world leaves the machine to the other pages.
    await debug(page, '__a.pause()');
  };
  await boot();
  page.setDefaultTimeout(8000);
  const box = async (selector: string): Promise<Box> => (await page.locator(selector).boundingBox())!;
  return {
    page,
    errors,
    boot,
    box,
    sizes: (): Promise<Record<string, number>> => debug(page, '__a.settings.get().interface'),
    edit: async (): Promise<void> => {
      await page.keyboard.press('F10');
      await page.click('.settings-tab[data-tab="interface"]');
      await page.waitForTimeout(350);
      await page.click('[data-act="edit-hud"]');
      await page.waitForTimeout(400);
    },
    drag: async (part: Part, by: number): Promise<void> => {
      const grip = await box(`[data-drag="${part}"]`);
      const x = grip.x + grip.width / 2;
      const y = grip.y + grip.height / 2;
      const [sx, sy] = GROW[part];
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + sx * by, y + sy * by * 0.4, { steps: 4 });
      await page.mouse.up();
      await page.waitForTimeout(60);
    },
  };
}

async function atSize(browser: Browser, url: string, width: number, height: number): Promise<void> {
  const at = `${width}×${height}`;
  const { page, errors, box, sizes, edit, drag } = await player(browser, url, width, height);
  await edit();
  check(!(await page.locator('.settings-layer').evaluate((el) => el.classList.contains('is-visible'))), `${at}: the settings sheet makes way`);
  await page.screenshot({ path: `${OUT}/${width}-default.png` });
  for (const part of Object.keys(PARTS) as Part[]) {
    const before = await box(PARTS[part]);
    await drag(part, 34);
    const big = await box(PARTS[part]);
    const frame = await box(`.hud-frame[data-part="${part}"]`);
    await drag(part, -70);
    const small = await box(PARTS[part]);
    check(big.width > before.width * 1.03 && small.width < big.width * 0.97, `${at}: ${part} grows and shrinks with its corner`, `${before.width} → ${big.width} → ${small.width}`);
    check(Math.abs(frame.x + 4 - big.x) < 2 && Math.abs(frame.width - 8 - big.width) < 2, `${at}: the frame stays round ${part}`, JSON.stringify({ frame, big }));
  }
  await page.screenshot({ path: `${OUT}/${width}-small.png` });
  for (const part of Object.keys(PARTS) as Part[]) await drag(part, 600);
  await page.locator('[data-range="whole"]').fill('1.4');
  await page.waitForTimeout(100);
  for (const part of Object.keys(PARTS) as Part[]) {
    const b = await box(PARTS[part]);
    check(b.x >= 0 && b.y >= 0 && b.x + b.width <= width && b.y + b.height <= height, `${at}: ${part} at its largest stays on the screen`, JSON.stringify(b));
  }
  await page.screenshot({ path: `${OUT}/${width}-largest.png` });
  await page.click('.hud-editor [data-act="reset"]');
  const reset = await sizes();
  check([reset.hudScale, ...Object.keys(PARTS).map((part) => reset[`${part}Scale`])].every((v) => v === 1), `${at}: Reset sizes`, JSON.stringify(reset));
  await page.keyboard.press('Escape');
  check(await page.locator('.hud-editor').evaluate((el) => el.classList.contains('hidden')), `${at}: Esc leaves the editor`);
  check(errors.length === 0, `${at}: no console errors`, errors.join(' | ').slice(0, 400));
}

async function kept(browser: Browser, url: string): Promise<void> {
  const { page, errors, boot, box, sizes, edit } = await player(browser, url, 1440, 900);
  const bagOpen = async (): Promise<boolean> => (await debug<{ open: boolean }>(page, '__a.inventory.state()')).open;
  await edit();
  await page.click('[data-pick="map"]');
  await page.locator('[data-range="part"]').fill('1.3');
  await page.keyboard.press('b');
  check(!(await bagOpen()), 'keys do not reach the game');
  await page.click('.hud-editor [data-act="done"]');
  const before = await box(PARTS.map);
  page.setDefaultTimeout(60_000);
  await boot();
  const after = await box(PARTS.map);
  check((await sizes()).mapScale === 1.3 && Math.abs(after.width - before.width) < 1, 'the map keeps its size after a reload', `${before.width} → ${after.width}`);
  const objective = await box(PARTS.objective);
  check(objective.y >= after.y + after.height, 'the objective moves down with a bigger map', JSON.stringify({ after, objective }));
  await page.click('#btn-gear');
  check(await bagOpen(), 'the menu buttons still take clicks');
  check(errors.length === 0, 'reload: no console errors', errors.join(' | ').slice(0, 400));
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const preview = process.env.SMOKE_URL ? null : await startPreview(Number(process.env.HUD_EDITOR_PORT ?? 4194));
  const url = process.env.SMOKE_URL ?? preview!.url;
  const browser = await launchChromium();
  try {
    // Layout only, no timing: two pages at a time share one browser.
    const runs = await Promise.allSettled([
      atSize(browser, url, 1280, 720).then(() => atSize(browser, url, 1920, 1080)),
      atSize(browser, url, 1440, 900).then(() => kept(browser, url)),
    ]);
    for (const run of runs) if (run.status === 'rejected') check(false, 'ran to the end', String(run.reason).slice(0, 600));
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(failed ? 'HUD EDITOR FAIL' : 'HUD EDITOR PASS');
  process.exitCode = failed ? 1 : 0;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
