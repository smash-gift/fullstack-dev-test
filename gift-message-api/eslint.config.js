import { readdirSync } from 'node:fs';
import js from '@eslint/js';
import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

// AGENTS.md "API": the import rules between modules and layers.
const WIRING = {
  regex: '(^|/)(config/|composition-root\\.js$|index\\.js$)',
  message: 'Modules never import config/, composition-root or index.',
};
const CORE = [
  {
    regex: '^(firebase-admin|firebase-functions|openai)(/|$)',
    message: 'domain and application never import Firebase or OpenAI.',
  },
  {
    regex: '(^|/)infra/',
    message: 'domain and application never import infra.',
  },
];
const otherInfra = (module) => ({
  regex: `(^|/)(?!${module}/)[\\w-]+/infra/`,
  message: 'A module never imports the infra of another module.',
});

const restrictImports = (files, patterns) => ({
  files,
  rules: { 'no-restricted-imports': ['error', { patterns }] },
});

// Read from the folder, so a new module is checked without editing this file.
const modules = readdirSync(`${import.meta.dirname}/src/modules`);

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
  // A later entry replaces the rule's options, so each one lists them all.
  ...modules.flatMap((module) => [
    restrictImports([`src/modules/${module}/**`], [WIRING, otherInfra(module)]),
    restrictImports(
      [`src/modules/${module}/{domain,application}/**`],
      [WIRING, ...CORE],
    ),
  ]),
  restrictImports(
    ['src/shared/**'],
    [{ regex: '(^|/)modules/', message: 'shared/ never imports a module.' }],
  ),
);
