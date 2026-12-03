import { defineConfig, devices } from "@playwright/test";

const externalBaseUrl = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: externalBaseUrl ?? "http://localhost:3000",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: externalBaseUrl
    ? undefined
    : [
        {
          command: "npm --prefix ../backend run dev",
          url: "http://localhost:4000/healthz",
          env: { PORT: "4000", LLM_PROVIDER: "fake", LOG_LEVEL: "warn", TRUST_PROXY_HOPS: "1" },
          reuseExistingServer: false,
        },
        {
          command: "npm run dev",
          url: "http://localhost:3000",
          env: { API_URL: "http://localhost:4000" },
          reuseExistingServer: false,
        },
      ],
});
