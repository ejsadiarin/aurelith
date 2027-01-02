/**
 * `npm run lint`: ESLint over src/ (eslint.config.js), each finding with how to fix it. The pre-commit hook calls `lint()`
 * with the staged text of the files in the commit (.githooks/pre-commit.mjs). Plain Node, so a commit needs no build step.
 */
import { pathToFileURL } from 'node:url';

const HINTS = {
  '@typescript-eslint/no-explicit-any': 'Use the real type, or unknown and check it.',
  '@typescript-eslint/no-floating-promises': 'Await it, or write void before it if that is meant.',
};

/**
 * Lines to show, empty when all is well; `null` when ESLint is not installed here. Without `files` it lints src/;
 * with `files` it lints what `read` gives for each.
 */
export async function lint({ cwd = process.cwd(), files, read } = {}) {
  let ESLint;
  try {
    ({ ESLint } = await import('eslint'));
    await import('typescript-eslint');
  } catch (e) {
    if (e?.code === 'ERR_MODULE_NOT_FOUND') return null;
    throw e;
  }
  const eslint = new ESLint({ cwd });
  const results = [];
  if (!files) results.push(...(await eslint.lintFiles(['src'])));
  else for (const file of files) results.push(...(await eslint.lintText(read(file), { filePath: file })));
  return results.flatMap((r) =>
    r.messages.filter((m) => m.severity === 2).map((m) => `${r.filePath.replace(`${cwd}/`, '')}:${m.line}:${m.column}  ${HINTS[m.ruleId] ?? m.message}  (${m.ruleId ?? 'parse'})`),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const found = await lint();
  if (found === null) {
    console.error('ESLint is not installed here: npm install');
    process.exit(1);
  }
  for (const line of found) console.log(line);
  console.log(found.length ? `lint: ${found.length} problem(s)` : 'lint: clean');
  process.exit(found.length ? 1 : 0);
}
