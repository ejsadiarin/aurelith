/**
 * `npm run env:check`: what machine this is and how the harness will render.
 * Run it first in a session (AGENTS.md → Environment). Prints the host kind
 * (native Linux or WSL), Node, the GPU, the tailnet address, the Chromium route
 * `launchChromium()` picks and the WebGL renderer that route actually gets.
 * Exits 1 only when something blocks work (Node too old, Chromium missing).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { chromium } from '@playwright/test';
import { chromiumPlan, launchChromium } from './lib/harness';

function run(cmd: string, args: string[]): string {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 }).trim();
  } catch {
    return '';
  }
}

function osName(): string {
  try {
    const match = /^PRETTY_NAME="?([^"\n]+)"?/m.exec(readFileSync('/etc/os-release', 'utf8'));
    if (match) return match[1];
  } catch {
    // not Linux
  }
  return process.platform;
}

const problems: string[] = [];
const notes: string[] = [];
const plan = chromiumPlan(false);
const line = (key: string, value: string): void => console.log(`${key.padEnd(10)} ${value}`);

line('host', `${hostname()} · ${plan.host === 'wsl' ? 'WSL2 (Windows box)' : plan.host === 'linux' ? 'native Linux' : process.platform} · ${osName()}`);

const [major, minor] = process.versions.node.split('.').map(Number);
const nodeOk = major > 20 || (major === 20 && minor >= 19);
line('node', `${process.versions.node} (${process.execPath})${nodeOk ? '' : ' — Vite 7 needs ≥ 20.19'}`);
if (!nodeOk) problems.push('Node is older than 20.19.');

const nvidia = run('nvidia-smi', ['--query-gpu=name,driver_version', '--format=csv,noheader']);
line('gpu', nvidia ? `${nvidia} (nvidia-smi)` : run('sh', ['-c', "lspci 2>/dev/null | grep -Ei 'vga|3d' | head -1"]) || 'none found');

const tailnet =
  run('tailscale', ['ip', '-4']).split('\n')[0] ||
  (existsSync('/mnt/c/Program Files/Tailscale/tailscale.exe')
    ? run('/mnt/c/Program Files/Tailscale/tailscale.exe', ['ip', '-4']).split(/\r?\n/)[0]
    : '');
line('tailnet', tailnet || 'not connected');
if (plan.host === 'wsl')
  notes.push('WSL NAT: :4180/:5173 answer inside WSL only; other devices use sirius (docs/DEPLOY.md).');
else if (plan.host === 'linux' && tailnet)
  notes.push(`Native: other tailnet devices reach this box's preview/dev at http://${tailnet}:4180 / :5173.`);

line('modules', existsSync('node_modules/.bin/vite') ? 'installed' : 'missing — run npm ci');
if (!existsSync('node_modules/.bin/vite')) problems.push('node_modules is missing (npm ci).');
line('dist', existsSync('dist/index.html') ? 'built' : 'not built — npm run build before browser checks');

line('chromium', `${plan.label}${plan.headless ? '' : ' — windows open on the desktop'}`);
if (!existsSync(chromium.executablePath())) {
  problems.push('Playwright Chromium is missing: ./node_modules/.bin/playwright install chromium');
} else {
  try {
    const browser = await launchChromium(false);
    const page = await browser.newPage();
    await page.setContent('<canvas id="c"></canvas>');
    const renderer = await page.evaluate(() => {
      const gl = (document.getElementById('c') as HTMLCanvasElement).getContext('webgl2');
      if (!gl) return 'no WebGL2';
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    });
    await browser.close();
    const software = /swiftshader|llvmpipe/i.test(renderer);
    line('webgl', `${renderer}${software ? ' — SOFTWARE' : ''}`);
    if (software && (nvidia || plan.route === 'wslg'))
      notes.push('A GPU is present but Chromium renders in software: fps numbers would be meaningless.');
  } catch (error) {
    problems.push(`Chromium failed to launch: ${String((error as Error).message).split('\n')[0]}`);
  }
}

for (const note of notes) console.log(`note       ${note}`);
for (const problem of problems) console.log(`PROBLEM    ${problem}`);
process.exit(problems.length ? 1 : 0);
