import js from '@eslint/js';
import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  { ignores: ['lib/', 'coverage/'] },
  js.configs.recommended,
  comments.recommended,
  {
    // Type-aware rules need the TypeScript program: .ts files only.
    files: ['**/*.ts'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    // AGENTS.md "Forbidden".
    rules: {
      '@eslint-community/eslint-comments/require-description': 'error',
      'no-console': 'error',
    },
  },
);
