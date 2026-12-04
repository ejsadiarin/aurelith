/**
 * Shared Playwright harness: preview server, Chromium launch and error capture.
 * Used by smoke.ts, shot.ts and clip.ts. Not a game module.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chromium, type Browser, type Page } from '@playwright/test';

export interface Preview {
  url: string;
  stop: () => Promise<void>;
}

const DEFAULT_PORT = 4199;

export async function startPreview(port = DEFAULT_PORT): Promise<Preview> {
  const external = process.env.SMOKE_URL || process.env.SHOT_URL;
  if (external) return { url: external.replace(/\/$/, ''), stop: async () => {} };
  if (!existsSync('dist/index.html')) {
    throw new Error('dist/ is missing — run `npm run build` first.');
  }
  const child: ChildProcess = spawn(
    'npx',
    ['vite', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { stdio: ['ignore', 'pipe', 'pipe'], detached: false },
  );
  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        return {
          url,
          stop: async () => {
            child.kill('SIGTERM');
            await new Promise<void>((resolve) => {
              child.once('exit', () => resolve());
              setTimeout(resolve, 3000);
            });
          },
        };
      }
    } catch {
      /* not up yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  child.kill('SIGTERM');
  throw new Error(`vite preview did not start on ${url}`);
}

const GPU_ARGS = [
  '--ignore-gpu-blocklist',
  '--enable-gpu',
  '--use-gl=egl',
  '--enable-webgl',
  '--disable-dev-shm-usage',
  '--enable-unsafe-swiftshader',
];

const SOFTWARE_ARGS = [
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
  '--disable-dev-shm-usage',
];

export async function launchChromium(software = false): Promise<Browser> {
  return chromium.launch({
    headless: true,
    args: software ? SOFTWARE_ARGS : GPU_ARGS,
  });
}

export function captureErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  return errors;
}

export interface WaitOptions {
  timeout?: number;
  url?: string;
}

export async function waitForPlaying(page: Page, options: WaitOptions = {}): Promise<void> {
  const timeout = options.timeout ?? 45_000;
  await page.waitForFunction(
    () => {
      const api = (window as unknown as { __aurelith?: { state: () => { mode: string } } })
        .__aurelith;
      return Boolean(api && api.state().mode === 'playing');
    },
    undefined,
    { timeout },
  );
}

export async function openGame(page: Page, baseUrl: string, query = ''): Promise<void> {
  const url = `${baseUrl}${query ? (query.startsWith('?') ? query : `?${query}`) : ''}`;
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForFunction(
    () => Boolean((window as unknown as { __aurelith?: unknown }).__aurelith),
    undefined,
    { timeout: 45_000 },
  );
}

/** Call the debug API in the page and await a Promise result. */
export async function debug<T = unknown>(page: Page, expression: string): Promise<T> {
  return page.evaluate(`(async () => { const __a = window.__aurelith; return (${expression}); })()`) as Promise<T>;
}

/**
 * Close a browser without hanging the script: SwiftShader Chromium sometimes
 * never resolves close(), which left smoke runs alive for hours after PASS.
 */
export async function closeBrowser(browser: { close: () => Promise<void>; process?: () => { kill: (signal?: string) => boolean } | null }): Promise<void> {
  const closed = browser.close().then(
    () => true,
    () => false,
  );
  const ok = await Promise.race([closed, new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 5000))]);
  if (!ok) browser.process?.()?.kill('SIGKILL');
}
