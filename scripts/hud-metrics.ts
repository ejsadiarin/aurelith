/**
 * HUD footprint audit (#8).
 *
 * Boots the game in the sandbox, measures the permanent HUD widgets at
 * 1440×900, asserts the total ≤ 9% and hotbar ≤ 4.3% (the owner chose the big bar, #151), and checks that no
 * visible gameplay text is below 11px. Also prints a mobile measurement.
 *
 *   npx tsx scripts/hud-metrics.ts
 *   SMOKE_URL=http://100.94.168.122:4180 npx tsx scripts/hud-metrics.ts
 */
import { launchChromium, closeBrowser, captureErrors, openGame, startPreview, waitForPlaying } from './lib/harness';

interface Metric {
  selector: string;
  width: number;
  height: number;
  area: number;
  percent: number;
  minFont: number;
}

async function measure(
  width: number,
  height: number,
  url: string,
): Promise<{ metrics: Metric[]; total: number; hotbar: number; minFont: number; errors: string[] }> {
  // Layout only, so any renderer will do; the software one needs up to a minute just to boot.
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = captureErrors(page);
  try {
    await openGame(page, url, 'play=1&sandbox=1&seed=1&debug=1&mute=1');
    await waitForPlaying(page);
    await page.evaluate(() => {
      const api = (window as unknown as { __aurelith: { teleport: (x: number, z: number) => void } })
        .__aurelith;
      api.teleport(0, 12);
    });
    await page.waitForTimeout(700);
    const data = await page.evaluate(
      ({ viewportWidth, viewportHeight }) => {
        const selectors = [
          '#hud-vitals',
          '.hotbar-wrap',
          '.objective-card',
          '.side-left',
          '.utility-rail',
        ];
        const viewportArea = viewportWidth * viewportHeight;
        const metrics = selectors.map((selector) => {
          const el = document.querySelector<HTMLElement>(selector);
          if (!el) {
            return { selector, width: 0, height: 0, area: 0, percent: 0, minFont: 0 };
          }
          const rect = el.getBoundingClientRect();
          const area = Math.max(0, rect.width * rect.height);
          let minFont = Number.POSITIVE_INFINITY;
          el.querySelectorAll<HTMLElement>('*').forEach((node) => {
            const style = getComputedStyle(node);
            if (
              style.display === 'none' ||
              style.visibility === 'hidden' ||
              node.getClientRects().length === 0 ||
              !node.textContent?.trim()
            ) {
              return;
            }
            const fontSize = parseFloat(style.fontSize);
            if (Number.isFinite(fontSize) && fontSize > 0 && fontSize < minFont) minFont = fontSize;
          });
          return {
            selector,
            width: Math.round(rect.width),
            height: Math.round(rect.height),
            area: Math.round(area),
            percent: (area / viewportArea) * 100,
            minFont: Number.isFinite(minFont) ? minFont : 0,
          };
        });
        const permanent = metrics.reduce((sum, metric) => sum + metric.percent, 0);
        const hotbar = metrics.find((metric) => metric.selector === '.hotbar-wrap')?.percent ?? 0;
        const minFont = Math.min(
          ...metrics.filter((metric) => metric.minFont > 0).map((metric) => metric.minFont),
        );
        return { metrics, permanent, hotbar, minFont };
      },
      { viewportWidth: width, viewportHeight: height },
    );
    return { ...data, errors };
  } finally {
    await closeBrowser(browser);
  }
}

async function main(): Promise<void> {
  const external = process.env.SMOKE_URL;
  const preview = external ? null : await startPreview(Number(process.env.HUD_PORT ?? 4196));
  const url = external ?? preview!.url;
  try {
    console.log('Measured permanent HUD (default, out of combat):');
    const desktop = await measure(1440, 900, url);
    for (const metric of desktop.metrics) {
      console.log(
        `  ${metric.selector.padEnd(16)} ${String(metric.width).padStart(4)}×${String(metric.height).padEnd(4)} ${metric.percent.toFixed(2).padStart(5)}%  min font ${metric.minFont.toFixed(1)}px`,
      );
    }
    console.log(
      `  TOTAL ${desktop.permanent.toFixed(2)}% (budget 9%) · hotbar ${desktop.hotbar.toFixed(2)}% (budget 4.3%)`,
    );
    const mobile = await measure(390, 844, url);
    console.log(
      `Mobile 390×844: total ${mobile.permanent.toFixed(2)}% · hotbar ${mobile.hotbar.toFixed(2)}% · min font ${mobile.minFont.toFixed(1)}px`,
    );
    const errors = [...desktop.errors, ...mobile.errors];
    let failed = false;
    if (desktop.permanent > 9) {
      console.error(`FAIL: permanent HUD ${desktop.permanent.toFixed(2)}% > 9%`);
      failed = true;
    }
    if (desktop.hotbar > 4.3) {
      console.error(`FAIL: hotbar ${desktop.hotbar.toFixed(2)}% > 4.3%`);
      failed = true;
    }
    if (desktop.minFont > 0 && desktop.minFont < 11) {
      console.error(`FAIL: gameplay HUD text ${desktop.minFont.toFixed(1)}px < 11px`);
      failed = true;
    }
    if (errors.length > 0) {
      console.error('console errors:');
      for (const error of errors) console.error(`  - ${error}`);
      failed = true;
    }
    process.exitCode = failed ? 1 : 0;
    if (!failed) console.log('HUD PASS');
  } finally {
    if (preview) await preview.stop();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
