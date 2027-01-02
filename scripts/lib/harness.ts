/**
 * Shared Playwright harness: preview server, Chromium launch and error capture.
 * Used by smoke.ts, shot.ts and clip.ts. Not a game module.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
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

/**
 * Headless GPU args for hosts without a usable render node (and for WSL, whose
 * headless Chromium renders in SwiftShader whatever the args).
 */
const GPU_ARGS = [
  '--ignore-gpu-blocklist',
  '--enable-gpu',
  '--use-gl=egl',
  '--enable-webgl',
  '--disable-dev-shm-usage',
  '--enable-unsafe-swiftshader',
];

/**
 * Native Linux with a GPU (orion: Fedora + RTX 4060, proprietary driver): headless
 * Chromium on ANGLE's GL-EGL backend renders on the GPU ("ANGLE (NVIDIA Corporation,
 * NVIDIA GeForce RTX 4060 Laptop GPU/PCIe/SSE2, OpenGL ES 3.2)"). `--use-gl=egl`
 * (GPU_ARGS) silently falls back to SwiftShader there. Vsync and the frame-rate
 * limit are off as on WSLg, so fps numbers are uncapped render throughput; judge
 * hitches with `graphics.fpsCap` 60. SwiftShader stays enabled as the fallback.
 */
const NATIVE_GPU_ARGS = [
  '--ignore-gpu-blocklist',
  '--enable-gpu',
  '--use-angle=gl-egl',
  '--disable-gpu-vsync',
  '--disable-frame-rate-limit',
  '--disable-dev-shm-usage',
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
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

/** Which kind of machine the harness runs on (see "Environment" in AGENTS.md). */
export type HostKind = 'wsl' | 'linux' | 'other';

export function hostKind(): HostKind {
  if (process.platform !== 'linux') return 'other';
  if (existsSync('/dev/dxg')) return 'wsl';
  try {
    if (/microsoft/i.test(readFileSync('/proc/version', 'utf8'))) return 'wsl';
  } catch {
    // no /proc: not WSL
  }
  return 'linux';
}

/** A DRM render node or the NVIDIA device: native Linux has a GPU to render on. */
function hasRenderNode(): boolean {
  return existsSync('/dev/dri/renderD128') || existsSync('/dev/nvidia0');
}

export type GpuRoute = 'wslg' | 'headless' | 'software';

export interface ChromiumPlan {
  route: GpuRoute;
  host: HostKind;
  headless: boolean;
  args: string[];
  /** Short human label for logs and `npm run env:check`. */
  label: string;
}

/**
 * How `launchChromium` will launch. `software` forces SwiftShader (deterministic
 * pixels). Otherwise the route is AURELITH_GPU, else by host: WSL with a display
 * → `wslg` (headed, host GPU through d3d12); anything else → `headless`, which on
 * native Linux with a render node uses ANGLE GL-EGL on the GPU (NATIVE_GPU_ARGS).
 * Overrides: AURELITH_CHROMIUM_ARGS (space-separated, replaces the arg list),
 * AURELITH_HEADED=1|0, AURELITH_GPU=wslg|headless|software.
 */
export function chromiumPlan(software = false): ChromiumPlan {
  const host = hostKind();
  const display = Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
  const fallback: GpuRoute = host === 'wsl' && display ? 'wslg' : 'headless';
  const requested = process.env.AURELITH_GPU;
  const route: GpuRoute = software
    ? 'software'
    : requested === 'wslg' || requested === 'headless' || requested === 'software'
      ? requested
      : fallback;
  const native = route === 'headless' && host === 'linux' && hasRenderNode();
  const preset =
    route === 'software' ? SOFTWARE_ARGS : route === 'wslg' ? WSLG_ARGS : native ? NATIVE_GPU_ARGS : GPU_ARGS;
  const override = process.env.AURELITH_CHROMIUM_ARGS?.trim();
  const args = override ? override.split(/\s+/) : [...preset];
  const headedEnv = process.env.AURELITH_HEADED;
  const headless = headedEnv !== undefined ? headedEnv !== '1' : route !== 'wslg';
  const label = override
    ? `${route} (custom args)`
    : route === 'software'
      ? 'software (SwiftShader)'
      : route === 'wslg'
        ? 'wslg (headed, d3d12 → host GPU)'
        : native
          ? 'headless (native GPU, ANGLE GL-EGL)'
          : 'headless (EGL; SwiftShader fallback)';
  return { route, host, headless, args, label };
}

export async function launchChromium(software = false): Promise<Browser> {
  const plan = chromiumPlan(software);
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (value !== undefined) env[key] = value;
  if (plan.route === 'wslg' && !env.GALLIUM_DRIVER) env.GALLIUM_DRIVER = 'd3d12';
  return chromium.launch({ headless: plan.headless, args: plan.args, env });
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
  // e.g. AURELITH_QUERY=rig=classic runs any check on the older heroes (#75).
  const extra = process.env.AURELITH_QUERY;
  if (extra) query = query ? `${query}&${extra}` : extra;
  // #305: a check's mouse is the cursor; only who asks for the crosshair in the Training Grounds gets it.
  if (!/\bcrosshair=/.test(query)) query = query ? `${query}&crosshair=off` : 'crosshair=off';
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
