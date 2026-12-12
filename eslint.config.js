import eslint from '@eslint/js';
import { defineConfig } from 'eslint/config';
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';
import tenantIsolation from './eslint.tenant-isolation.cjs';

export default defineConfig(
  {
    ignores: [
      '**/dist/**',
      '**/coverage/**',
      '**/node_modules/**',
      '**/.next/**',
      '**/next-env.d.ts',
      '.code-review-graph/**',
      '.codegraph/**',
      '.claude/**',
      // Deliberately broken sources that prove the architecture rules; not part of any tsconfig.
      'tools/depcruise-fixtures/**',
    ],
  },
  eslint.configs.recommended,
  {
    // tsx/mts/cts included so the Next.js app (task 9.1) is linted from day one.
    files: ['**/*.{ts,tsx,mts,cts}'],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: {
        // Type-aware rules for every workspace; each tsconfig only includes its own src/.
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    // Plain JS config files are not part of any tsconfig, so skip type-aware linting there.
    files: ['**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
  },
  {
    // Operational scripts (smoke tests) run on plain Node 22 outside any tsconfig; declare the
    // few globals they use instead of pulling in a `globals` dependency.
    files: ['scripts/**/*.mjs', 'web/scripts/**/*.mjs'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: {
      globals: {
        console: 'readonly',
        process: 'readonly',
        fetch: 'readonly',
        setTimeout: 'readonly',
      },
    },
  },
  {
    // Next.js rules (react, react-hooks, @next/next, a11y basics) for the web workspace only, so the
    // backend keeps its plain typescript-eslint rule set.
    files: ['web/**/*.{ts,tsx,js,mjs}'],
    extends: [nextCoreWebVitals],
    settings: { next: { rootDir: 'web' } },
  },
  ...tenantIsolation,
  prettier,
);
