/**
 * #217: the start and the way into the Training Grounds must not hang again.
 *
 *   npm run boot:check      (production preview, ~40 s; BOOT_URL=http://… checks a deploy)
 *
 * Counts what a slow machine pays for, not only seconds: shader programs linked by the click on the Training
 * Grounds (Windows builds each for tens of milliseconds, and used to build 165 of them there), programs that were
 * not ready before the first frame, the longest stand-still, and the time to the title on this machine.
 */
import { captureErrors, closeBrowser, launchChromium, startPreview } from './lib/harness';

interface Marks {
  links: number;
  ready: number;
  frames: Array<[at: number, ms: number]>;
}

const LIMITS = {
  /** Linked by entering the Grounds: 4 to 5 measured. */
  links: 12,
  /** The longest frame of entering on orion (ms): 180 measured, 1340 before. */
  still: 450,
  /** To the title on orion, everything in its cache (ms): 7000 measured, 10 800 before. */
  title: 9500,
};

let failed = false;
const check = (ok: boolean, text: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`);
  if (!ok) failed = true;
};

async function main(): Promise<void> {
  const preview = process.env.BOOT_URL ? null : await startPreview(4396);
  const url = process.env.BOOT_URL ?? preview!.url;
  const browser = await launchChromium(false);
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = captureErrors(page);
    await page.addInitScript(`(() => {
      const m = (window.__marks = { links: 0, ready: 0, frames: [] });
      const link = WebGL2RenderingContext.prototype.linkProgram;
      WebGL2RenderingContext.prototype.linkProgram = function (p) { m.links++; return link.call(this, p); };
      addEventListener('DOMContentLoaded', () => {
        const label = document.getElementById('boot-progress-label');
        new MutationObserver(() => { if (label.textContent === 'Ready' && !m.ready) m.ready = performance.now(); }).observe(label, { childList: true, characterData: true, subtree: true });
      });
      let last = performance.now();
      const tick = (now) => { m.frames.push([last, now - last]); last = now; requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    })()`);
    const marks = (): Promise<Marks> => page.evaluate('window.__marks') as Promise<Marks>;
    await page.goto(`${url}/?mute=1`, { waitUntil: 'commit' });
    await page.waitForFunction('window.__marks && window.__marks.ready > 0', undefined, { timeout: 120_000 });
    const boot = await marks();
    check(boot.ready < LIMITS.title, `the title stands after ${(boot.ready / 1000).toFixed(1)} s (limit ${LIMITS.title / 1000} s), ${boot.links} programs`);
    // The first-start benchmark picks its preset 2.4 s in.
    await page.waitForTimeout(4000);
    const before = await marks();
    const at = (await page.evaluate('performance.now()')) as number;
    await page.locator('button', { hasText: /training/i }).first().click();
    await page.waitForFunction("document.body.classList.contains('is-training')", undefined, { timeout: 30_000 });
    await page.waitForTimeout(5000);
    const after = await marks();
    const links = after.links - before.links;
    const still = Math.max(...after.frames.filter(([start]) => start >= at - 50).map(([, ms]) => ms));
    check(links <= LIMITS.links, `the Training Grounds link ${links} programs (limit ${LIMITS.links})`);
    check(still < LIMITS.still, `and nothing stands still for longer than ${still.toFixed(0)} ms (limit ${LIMITS.still} ms)`);
    check(errors.length === 0, `no console errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
  console.log(failed ? 'BOOT FAIL' : 'BOOT PASS');
  if (failed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
