/**
 * `npm run gates`: run only the checks a change needs, against one shared
 * preview server, fastest first, stopping at the first failure.
 *
 *   npm run gates                   checks for the changes since the upstream branch (+ uncommitted + untracked)
 *   npm run gates -- --all          every check (once a day, while nobody plays)
 *   npm run gates -- --polite       waits before each browser check while Firefox is open (the owner plays) or memory is short
 *   npm run gates -- --only smoke,arts
 *   npm run gates -- --base HEAD~3  diff against another ref
 *   npm run gates -- --dry-run      print the selection and why, run nothing
 *   npm run gates -- --keep-going   run everything selected even after a failure
 *   npm run gates -- --shots        also makes the contact sheets and clips (docs/shots)
 *   npm run gates -- --jobs 2       parallel slots for timing-free browser checks (default 3)
 *
 * The selection map lives in `scripts/lib/gateMap.ts`. Logs → `.logs/gates/<id>.log`.
 */
import { spawn, execSync } from 'node:child_process';
import { createWriteStream, mkdirSync, readFileSync } from 'node:fs';
import { GATES, selectGates, type Gate, scriptFile } from './lib/gateMap';
import { startPreview } from './lib/harness';

const args = process.argv.slice(2);
const flag = (name: string): boolean => args.includes(`--${name}`);
const value = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const LOGS = '.logs/gates';
const scripts = (JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }).scripts;

function sh(cmd: string): string {
  try {
    return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

function changedFiles(): { base: string; files: string[] } {
  const base = value('base') ?? (sh('git rev-parse --abbrev-ref --symbolic-full-name @{upstream}') || 'HEAD');
  const lines = [sh(`git diff --name-only ${base}`), sh('git diff --name-only'), sh('git ls-files --others --exclude-standard')].join('\n');
  let files = [...new Set(lines.split('\n').filter(Boolean))].sort();
  // A new npm script is not an infrastructure change; dependencies are.
  if (files.includes('package.json') && !depsChanged(base)) files = files.filter((f) => f !== 'package.json');
  return { base, files };
}

function depsChanged(base: string): boolean {
  const before = sh(`git show ${base}:package.json`);
  if (!before) return true;
  const pick = (text: string): string => {
    const j = JSON.parse(text) as Record<string, unknown>;
    return JSON.stringify([j.dependencies, j.devDependencies, j.overrides, j.engines, j.type]);
  };
  return pick(before) !== pick(readFileSync('package.json', 'utf8'));
}

const fmt = (ms: number): string => (ms < 60_000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.floor(ms / 60_000)}m${String(Math.round((ms % 60_000) / 1000)).padStart(2, '0')}s`);

interface Result {
  gate: Gate;
  ok: boolean;
  ms: number;
}

/**
 * Contact sheets and clips are for people, not for checking: they cost time, and rewrote hundreds of files in
 * docs/shots at every run. Off here (`--shots` turns them on); a check run by hand still makes them.
 */
function noPictures(gate: Gate): Record<string, string> {
  const file = scriptFile(gate, scripts);
  if (flag('shots') || !file) return {};
  const names = [...readFileSync(file, 'utf8').matchAll(/process\.env\.(\w+_SHOTS) [!=]== '0'/g)].map((m) => m[1]);
  return Object.fromEntries(names.map((name) => [name, '0']));
}

function run(gate: Gate, env: Record<string, string>): Promise<Result> {
  const t0 = Date.now();
  const log = createWriteStream(`${LOGS}/${gate.id}.log`);
  return new Promise((resolve) => {
    const child = spawn('npm', ['run', gate.script], { env: { ...noPictures(gate), ...process.env, ...env, ...gate.env }, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.pipe(log, { end: false });
    child.stderr.pipe(log, { end: false });
    child.on('close', (code) => log.end(() => report(code)));
    const report = (code: number | null): void => {
      const r = { gate, ok: code === 0, ms: Date.now() - t0 };
      console.log(`${r.ok ? '✓' : '✗'} ${gate.id.padEnd(9)} ${fmt(r.ms).padStart(7)}`);
      if (!r.ok) {
        const text = readFileSync(`${LOGS}/${gate.id}.log`, 'utf8').split('\n');
        const fails = text.filter((l) => /FAIL|Error|error TS|✗|×/.test(l)).slice(0, 12);
        for (const l of (fails.length ? fails : text.slice(-15))) console.log(`    ${l.slice(0, 240)}`);
        console.log(`    full log: ${LOGS}/${gate.id}.log`);
      }
      resolve(r);
    };
  });
}

/** `--polite`: no game window while the owner plays in Firefox, or with less than 4000 MB to spare. */
async function clear(): Promise<void> {
  if (!flag('polite')) return;
  const busy = (): boolean => sh("pgrep -x 'firefox|firefox-bin'") !== '' || Number(sh("free -m | awk 'NR==2{print $7}'") || 9999) < 4000;
  if (busy()) console.log('… waiting: Firefox is open or memory is short');
  while (busy()) await new Promise((r) => setTimeout(r, 10_000));
}

async function main(): Promise<void> {
  mkdirSync(LOGS, { recursive: true });
  const only = value('only')?.split(',');
  const { base, files } = changedFiles();
  const selection = only
    ? { gates: GATES.filter((g) => only.includes(g.id) || g.id === 'build'), reasons: Object.fromEntries(only.map((id) => [id, '--only'])) }
    : selectGates(files, scripts, flag('all'));
  const unknown = only?.filter((id) => !GATES.some((g) => g.id === id)) ?? [];
  if (unknown.length) {
    console.log(`unknown gate(s): ${unknown.join(', ')} · known: ${GATES.map((g) => g.id).join(', ')}`);
    process.exit(2);
  }
  console.log(`gates: ${files.length} changed file(s) vs ${base}${flag('all') ? ' · --all' : ''}`);
  for (const g of selection.gates) console.log(`  ${g.id.padEnd(9)} ${selection.reasons[g.id] ?? 'build first'}`);
  const skipped = GATES.filter((g) => !selection.gates.includes(g)).map((g) => g.id);
  if (skipped.length) console.log(`  skipped: ${skipped.join(', ')}`);
  if (flag('dry-run')) return;

  const t0 = Date.now();
  const keepGoing = flag('keep-going');
  const jobs = Math.max(1, Number(value('jobs') ?? 3));
  const results: Result[] = [];
  const failed = (): boolean => !keepGoing && results.some((r) => !r.ok);

  // Build and unit tests first (the preview serves the fresh dist/).
  for (const g of selection.gates.filter((x) => !x.browser)) {
    if (failed()) break;
    results.push(await run(g, {}));
  }
  const browser = selection.gates.filter((g) => g.browser);
  if (!failed() && browser.length) {
    const preview = await startPreview(Number(process.env.GATES_PORT ?? 4170));
    const env = { SMOKE_URL: preview.url };
    try {
      // Timing-free checks share the machine; the rest run alone.
      const pool = browser.filter((g) => g.parallel);
      let next = 0;
      await Promise.all(
        Array.from({ length: Math.min(jobs, pool.length) }, async () => {
          while (next < pool.length && !failed()) {
            await clear();
            if (next < pool.length) results.push(await run(pool[next++], env));
          }
        }),
      );
      for (const g of browser.filter((x) => !x.parallel)) {
        if (failed()) break;
        await clear();
        results.push(await run(g, env));
      }
    } finally {
      await preview.stop();
    }
  }

  const bad = results.filter((r) => !r.ok);
  const notRun = selection.gates.filter((g) => !results.some((r) => r.gate === g)).map((g) => g.id);
  console.log(`\n${bad.length ? 'GATES FAIL' : 'GATES PASS'} · ${results.length - bad.length}/${results.length} passed in ${fmt(Date.now() - t0)}${notRun.length ? ` · not run: ${notRun.join(', ')}` : ''}`);
  process.exit(bad.length || notRun.length ? 1 : 0);
}

void main();
