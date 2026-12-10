import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests against the real stack: the browser, the Next.js Route Handler, the backend
 * and its OpenAI adapter. Only OpenAI is replaced, by a local mock server (e2e/mock-openai.ts),
 * so the tests need no key and get deterministic messages.
 *
 * Ports and the build folder differ from `npm run dev`, so both can run at the same time.
 */
const MOCK_OPENAI_PORT = 4199;
const BACKEND_PORT = 4100;
const WEB_PORT = 3100;
const INTERNAL_API_KEY = "e2e-internal-api-key-0123456789";

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      command: "npx tsx e2e/mock-openai.ts",
      port: MOCK_OPENAI_PORT,
      env: { MOCK_OPENAI_PORT: String(MOCK_OPENAI_PORT) },
      reuseExistingServer: false,
    },
    {
      command: "npx tsx src/server.ts",
      cwd: "../backend",
      url: `http://127.0.0.1:${BACKEND_PORT}/health`,
      env: {
        PORT: String(BACKEND_PORT),
        HOST: "127.0.0.1",
        INTERNAL_API_KEY,
        OPENAI_API_KEY: "e2e-not-a-real-key",
        OPENAI_BASE_URL: `http://127.0.0.1:${MOCK_OPENAI_PORT}/v1`,
      },
      reuseExistingServer: false,
    },
    {
      command: `npx next build && npx next start --port ${WEB_PORT}`,
      url: `http://127.0.0.1:${WEB_PORT}`,
      timeout: 240_000,
      env: {
        NEXT_E2E: "1",
        BACKEND_URL: `http://127.0.0.1:${BACKEND_PORT}`,
        INTERNAL_API_KEY,
        TRUST_PROXY_HEADERS: "false",
      },
      reuseExistingServer: false,
    },
  ],
});
