/**
 * The git hooks of .githooks/ (#297), each in a throwaway repository with its own config: one case it refuses and one it
 * lets pass. The repository of this checkout is never touched.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const HOOKS = resolve('.githooks');
const env = {
  // Without the GIT_* of a hook that runs the tests, and without this computer's git settings.
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))),
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'test',
  GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_NAME: 'test',
  GIT_COMMITTER_EMAIL: 'test@example.invalid',
  GIT_EDITOR: 'true',
};

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

interface Run {
  ok: boolean;
  out: string;
}

class Repo {
  constructor(readonly dir: string) {}

  git(...args: string[]): Run {
    const r = spawnSync('git', args, { cwd: this.dir, env, encoding: 'utf8' });
    return { ok: r.status === 0, out: `${r.stdout}${r.stderr}` };
  }

  /** A git command that has to work. */
  must(...args: string[]): void {
    const r = this.git(...args);
    if (!r.ok) throw new Error(`git ${args.join(' ')}\n${r.out}`);
  }

  write(file: string, text: string | Buffer): void {
    mkdirSync(dirname(join(this.dir, file)), { recursive: true });
    writeFileSync(join(this.dir, file), text);
  }

  add(file: string, text: string | Buffer): void {
    this.write(file, text);
    this.must('add', '-f', file);
  }

  commit(message = 'test(hooks): a change'): Run {
    return this.git('commit', '-q', '-m', message);
  }

  /** Put the index and the folder back after a refused commit. */
  undo(): void {
    this.must('reset', '-q', '--hard');
  }
}

function folder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'aurelith-hooks-'));
  made.push(dir);
  return dir;
}

function repo(files: Record<string, string> = {}): Repo {
  const r = new Repo(folder());
  r.must('init', '-q', '-b', 'main');
  r.write('start.txt', 'start\n');
  for (const [file, text] of Object.entries(files)) r.write(file, text);
  r.must('add', '-A');
  r.must('commit', '-q', '-m', 'chore(test): start');
  r.must('config', 'core.hooksPath', HOOKS);
  return r;
}

const MB = 1024 * 1024;

describe('pre-push', () => {
  it('refuses main from a worktree, and lets a branch and the main checkout through', () => {
    const remote = new Repo(folder());
    remote.must('init', '-q', '--bare');
    const main = repo();
    main.must('remote', 'add', 'origin', remote.dir);
    expect(main.git('push', '-q', 'origin', 'main').ok).toBe(true);

    const tree = new Repo(join(folder(), 'tree'));
    main.must('worktree', 'add', '-q', '-b', 'work', tree.dir);
    tree.add('more.txt', 'more\n');
    expect(tree.commit().ok).toBe(true);

    const refused = tree.git('push', '-q', 'origin', 'HEAD:main');
    expect(refused.ok).toBe(false);
    expect(refused.out).toContain('Merge into the local main first, then run scripts/deploy-release.sh');
    expect(tree.git('push', '-q', 'origin', 'work').ok).toBe(true);

    // The way of scripts/deploy-release.sh: merged into main, then pushed from the main checkout by its commit.
    main.must('merge', '-q', 'work');
    const sha = main.git('rev-parse', 'main').out.trim();
    expect(main.git('push', '-q', 'origin', `${sha}:refs/heads/main`).ok).toBe(true);
  });
});

describe('commit-msg', () => {
  it('refuses a first line that is not type(area): text', () => {
    const r = repo();
    r.add('a.txt', 'a\n');
    for (const message of ['Fix the parry', 'fix: the parry', 'fixed(combat): the parry', 'fix(combat):the parry']) {
      const got = r.commit(message);
      expect(got.ok, message).toBe(false);
      expect(got.out).toContain('example: fix(combat):');
    }
  });

  it("lets the form pass, unfinished work, and git's own reverts", () => {
    const r = repo();
    const messages = ['feat(ui,world): a thing', 'fix(combat)!: a thing', 'wip: half of it', 'wip: feat(armour): the first form', 'Revert "feat(ui): a thing"', 'Reapply "feat(ui): a thing"'];
    messages.forEach((message, i) => {
      r.add(`f${i}.txt`, `${i}\n`);
      expect(r.commit(message).out, message).toBe('');
    });
    r.must('revert', '--no-edit', 'HEAD');
  });

  it('lets a merge pass, whatever it is called', () => {
    const r = repo();
    r.must('checkout', '-q', '-b', 'side');
    r.add('side.txt', 's\n');
    r.must('commit', '-q', '-m', 'feat(test): side');
    r.must('checkout', '-q', 'main');
    r.must('merge', '-q', '--no-ff', '-m', 'merge: the side work', 'side');
  });
});

describe('pre-commit: files', () => {
  it('refuses Python caches, also added by force', () => {
    const r = repo();
    r.add('tool/__pycache__/x.pyc', 'x');
    const got = r.commit();
    expect(got.ok).toBe(false);
    expect(got.out).toContain('git restore --staged tool/__pycache__/x.pyc');
    r.undo();
    r.add('tool/x.py', 'print()\n');
    expect(r.commit().ok).toBe(true);
  });

  it('lets a tracked cache be taken out', () => {
    const r = repo({ 'tool/__pycache__/x.pyc': 'x' });
    r.must('rm', '-q', '--cached', 'tool/__pycache__/x.pyc');
    expect(r.commit().ok).toBe(true);
  });

  it('refuses a screenshot over 500 KB or in another format', () => {
    const r = repo();
    r.add('docs/shots/1/big.jpg', Buffer.alloc(500 * 1024 + 1));
    r.add('docs/shots/1/plain.png', 'png');
    const got = r.commit();
    expect(got.ok).toBe(false);
    expect(got.out).toContain('docs/shots/1/big.jpg: Convert to WebP under 500 KB');
    expect(got.out).toContain('docs/shots/1/plain.png: Convert to WebP');
    r.undo();
    r.add('docs/shots/1/small.webp', Buffer.alloc(500 * 1024));
    r.add('elsewhere/photo.png', Buffer.alloc(600 * 1024));
    expect(r.commit().ok).toBe(true);
  });

  it('refuses over 8 MB in public/assets, unless .large-files lists it', () => {
    const r = repo();
    r.add('public/assets/big.glb', Buffer.alloc(8 * MB + 1));
    r.add('films/take.bin', Buffer.alloc(9 * MB));
    const got = r.commit();
    expect(got.ok).toBe(false);
    expect(got.out).toContain('public/assets/big.glb: Compress it');
    expect(got.out).not.toContain('films/take.bin:');
    r.add('.large-files', '# asked for by the owner\npublic/assets/big.glb\n');
    expect(r.commit().ok).toBe(true);
  });
});

describe('pre-commit: docs/MODULE_MAP.md', () => {
  const MAP = [
    '| Path | Responsibility |',
    '| --- | --- |',
    '| `src/core/Wading.ts`, `src/game/Swim.ts` | being in the water |',
    '| `src/world/*` | the world |',
    '| `src/ui/{Shop,Map}.ts` + `shop.css`, `src/visuals/Blade*.ts` | panels, with `Cape.ts` |',
    '',
  ].join('\n');
  const start = (): Repo =>
    repo({ 'docs/MODULE_MAP.md': MAP, 'src/core/Wading.ts': 'export const w = 1;\n', 'src/ui/Shop.ts': 'export const s = 1;\n', 'src/visuals/hero/Cape.ts': 'export const c = 1;\n' });

  it('refuses to delete or rename a file the map still names', () => {
    const r = start();
    for (const file of ['src/core/Wading.ts', 'src/ui/Shop.ts', 'src/visuals/hero/Cape.ts']) {
      r.must('rm', '-q', file);
      const got = r.commit();
      expect(got.ok, file).toBe(false);
      expect(got.out).toContain(`${file} is gone, but docs/MODULE_MAP.md still names it`);
      r.undo();
    }
    mkdirSync(join(r.dir, 'src/world'));
    r.must('mv', 'src/core/Wading.ts', 'src/world/Wading.ts');
    expect(r.commit().ok).toBe(false);
  });

  it('lets it go when the row changes in the same commit', () => {
    const r = start();
    r.must('rm', '-q', 'src/core/Wading.ts');
    r.add('docs/MODULE_MAP.md', MAP.replace('`src/core/Wading.ts`, ', ''));
    expect(r.commit().out).toBe('');
  });

  it('refuses a new file under src/ that is in no row', () => {
    const r = start();
    // `src/world/*` is that folder, not the ones below it.
    for (const file of ['src/core/New.ts', 'src/world/kingdom/New.ts']) {
      r.add(file, 'export const n = 1;\n');
      const got = r.commit();
      expect(got.ok, file).toBe(false);
      expect(got.out).toContain(`${file} is in no row of docs/MODULE_MAP.md. Add it to the row of its area`);
      r.undo();
    }
  });

  it('lets a new file pass when a row names it, its folder or its group', () => {
    const r = start();
    for (const file of ['src/world/Helper.ts', 'src/ui/Map.ts', 'src/ui/shop.css', 'src/visuals/BladeNew.ts', 'scripts/tool.ts']) r.add(file, '\n');
    expect(r.commit().out).toBe('');
  });

  it("in a merge, asks only about the committer's own files", () => {
    const r = start();
    r.add('clash.txt', 'one\n');
    r.must('commit', '-q', '-m', 'chore(test): clash');
    r.must('checkout', '-q', '-b', 'side');
    r.add('clash.txt', 'side\n');
    r.must('commit', '-q', '-m', 'chore(test): side');
    r.must('checkout', '-q', 'main');
    r.add('clash.txt', 'main\n');
    r.add('src/core/Older.ts', 'export const o = 1;\n');
    r.must('commit', '-q', '--no-verify', '-m', 'chore(test): from before the hooks');
    r.must('checkout', '-q', 'side');
    expect(r.git('merge', 'main').ok).toBe(false);
    r.add('clash.txt', 'both\n');
    r.add('src/core/Mine.ts', 'export const m = 1;\n');
    const got = r.git('commit', '--no-edit');
    expect(got.out).toContain('src/core/Mine.ts is in no row');
    expect(got.out).not.toContain('Older.ts');
    r.must('rm', '-q', '-f', 'src/core/Mine.ts');
    expect(r.git('commit', '--no-edit').ok).toBe(true);
  });

  it('every file the real map names by path under src/ is found by the reader', async () => {
    const { readMap } = (await import('../.githooks/map.mjs' as string)) as { readMap: (text: string) => { covers: (f: string) => boolean } };
    const map = readMap(readFileSync('docs/MODULE_MAP.md', 'utf8'));
    for (const file of ['src/core/Wading.ts', 'src/visuals/hero/locomotionBlend.ts', 'src/visuals/vfx/arts/pathArts.ts', 'src/world/anime/Rain.ts']) expect(map.covers(file), file).toBe(true);
    expect(map.covers('src/core/NobodyWroteThisDown.ts')).toBe(false);
  });
});

describe('pre-commit: ESLint on the changed files of src/', () => {
  const start = (): Repo => {
    const r = repo({
      'tsconfig.json': readFileSync('tsconfig.json', 'utf8'),
      'package.json': '{ "type": "module" }\n',
      '.gitignore': 'node_modules\n',
      'src/a.ts': 'export const a = 1;\n',
    });
    copyFileSync('eslint.config.js', join(r.dir, 'eslint.config.js'));
    symlinkSync(resolve('node_modules'), join(r.dir, 'node_modules'));
    r.must('add', 'eslint.config.js');
    r.must('commit', '-q', '--no-verify', '-m', 'chore(test): lint');
    // The link goes first, so the clean-up can never walk into the real packages.
    made.unshift(join(r.dir, 'node_modules'));
    return r;
  };

  it('refuses any and a forgotten await, and says what to do', () => {
    const r = start();
    r.add('src/a.ts', 'export const a: any = 1;\nasync function f(): Promise<void> {}\nexport function g(): void {\n  f();\n}\n');
    // What is linted is what is staged, not what the folder holds by now.
    r.write('src/a.ts', 'export const a = 1;\n');
    const got = r.commit();
    expect(got.ok).toBe(false);
    expect(got.out).toContain('src/a.ts:1:17  Use the real type, or unknown and check it.');
    expect(got.out).toContain('src/a.ts:4:3  Await it, or write void before it if that is meant.');
  });

  it('lets void through, and any at the debug boundary', () => {
    const r = start();
    r.add('src/a.ts', 'async function f(): Promise<void> {}\nexport function g(): void {\n  void f();\n}\n');
    r.add('src/debug/api.ts', 'export const api: any = 1;\n');
    expect(r.commit().out).toBe('');
  });
});
