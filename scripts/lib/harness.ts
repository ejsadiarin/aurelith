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
    // Own process group: `npx` forks `vite`, and killing only the npx wrapper
    // left the preview server listening after every run.
    { stdio: ['ignore', 'pipe', 'pipe'], detached: true },
  );
  const kill = (signal: NodeJS.Signals): void => {
    try {
      if (child.pid) process.kill(-child.pid, signal);
    } catch {
      child.kill(signal);
    }
  };
  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        return {
          url,
          stop: async () => {
            kill('SIGTERM');
            await new Promise<void>((resolve) => {
              child.once('exit', () => resolve());
              setTimeout(resolve, 3000);
            });
            kill('SIGKILL');
          },
        };
      }
    } catch {
      /* not up yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  kill('SIGKILL');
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

/**
 * WSL2 + WSLg: headless Chromium always falls back to SwiftShader, but a headed
 * window on the WSLg display with ANGLE-on-GL and Mesa's d3d12 Gallium driver
 * renders on the host GPU ("D3D12 (NVIDIA GeForce …)"). WSLg's vsync'd present
 * of a large window caps rAF near 20 fps at 1440×900 regardless of GPU load, so
 * vsync and the frame-rate limit are off: fps numbers here are uncapped render
 * throughput. Background throttling is disabled so an occluded test window keeps
 * a full rAF rate.
 */
const WSLG_ARGS = [
  '--use-angle=gl',
  '--enable-gpu',
  '--ignore-gpu-blocklist',
  '--disable-gpu-vsync',
  '--disable-frame-rate-limit',
  '--disable-dev-shm-usage',
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
];

const SOFTWARE_ARGS = [
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
  '--disable-dev-shm-usage',
];

function isWslg(): boolean {
  return existsSync('/dev/dxg') && Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
}

/**
 * Launch Chromium for the harness. `software` forces SwiftShader (deterministic
 * pixels). Otherwise: WSLg GPU route when available, else the headless GPU args.
 * Overrides: AURELITH_CHROMIUM_ARGS (space-separated, replaces the arg list),
 * AURELITH_HEADED=1|0, AURELITH_GPU=wslg|headless|software.
 */
export async function launchChromium(software = false): Promise<Browser> {
  const route = software
    ? 'software'
    : (process.env.AURELITH_GPU ?? (isWslg() ? 'wslg' : 'headless'));
  const preset = route === 'software' ? SOFTWARE_ARGS : route === 'wslg' ? WSLG_ARGS : GPU_ARGS;
  const override = process.env.AURELITH_CHROMIUM_ARGS?.trim();
  const args = override ? override.split(/\s+/) : preset;
  const headedEnv = process.env.AURELITH_HEADED;
  const headless = headedEnv !== undefined ? headedEnv !== '1' : route !== 'wslg';
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (value !== undefined) env[key] = value;
  if (route === 'wslg' && !env.GALLIUM_DRIVER) env.GALLIUM_DRIVER = 'd3d12';
  return chromium.launch({ headless, args, env });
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

const leavePromptPages = new WeakSet<Page>();

/**
 * The game asks "Leave site?" during a run (#32). Harness reloads and
 * navigations accept it; any other dialog is dismissed as before.
 */
export function acceptLeavePrompts(page: Page): void {
  if (leavePromptPages.has(page)) return;
  leavePromptPages.add(page);
  page.on('dialog', (dialog) => {
    if (dialog.type() === 'beforeunload') void dialog.accept().catch(() => undefined);
    else void dialog.dismiss().catch(() => undefined);
  });
}

export async function openGame(page: Page, baseUrl: string, query = ''): Promise<void> {
  acceptLeavePrompts(page);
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
 * Close a browser without hanging the script: SwiftShader Chromium and headed
 * WSLg Chromium sometimes never resolve close(), which left runs alive after PASS.
 */
export async function closeBrowser(browser: { close: () => Promise<void>; process?: () => { kill: (signal?: string) => boolean } | null }): Promise<void> {
  const closed = browser.close().then(
    () => true,
    () => false,
  );
  const ok = await Promise.race([closed, new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 5000))]);
  if (!ok) browser.process?.()?.kill('SIGKILL');
}
