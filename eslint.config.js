// ESLint here holds only rules that were written rules before (#297); style is not its job.
// `npm run lint` (scripts/lint.mjs) runs it and says how to fix what it finds.
import tseslint from 'typescript-eslint';

export default [
  {
    files: ['src/**/*.ts'],
    languageOptions: { parser: tseslint.parser, parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
    },
  },
  // The debug API is the one boundary where `any` is allowed.
  { files: ['src/debug/**/*.ts'], rules: { '@typescript-eslint/no-explicit-any': 'off' } },
];
