import js from "@eslint/js";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import prettier from "eslint-config-prettier";
import globals from "globals";
import tseslint from "typescript-eslint";

const WEB_FILES = ["web/**/*.{js,jsx,ts,tsx,mjs}"];

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/.next/**",
      "**/coverage/**",
      "**/playwright-report/**",
      "**/test-results/**",
      "web/next-env.d.ts",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.node },
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  // Next.js rules apply to the web workspace only.
  ...nextCoreWebVitals.map((config) => ({ ...config, files: WEB_FILES })),
  {
    files: WEB_FILES,
    settings: { next: { rootDir: "web" } },
    languageOptions: { globals: { ...globals.browser } },
  },
  // Hexagonal rule (SPEC §5): domain/ and application/ never import infrastructure.
  {
    files: ["backend/src/domain/**/*.ts", "backend/src/application/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["express", "express-*", "@google/genai", "redis", "rate-limit-redis"],
              message: "domain/ and application/ must not depend on infrastructure.",
            },
            {
              group: ["**/adapters/**", "**/config/**"],
              message: "domain/ and application/ must not import adapters or config.",
            },
          ],
        },
      ],
    },
  },
  prettier,
);
