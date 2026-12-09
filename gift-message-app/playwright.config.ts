import { defineConfig, devices } from '@playwright/test';

// Runs against the stack `docker compose up` already serves, with the fake
// LLM provider: starting it here would hide which fake mode it runs in.
export default defineConfig({
  testDir: './e2e',
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
