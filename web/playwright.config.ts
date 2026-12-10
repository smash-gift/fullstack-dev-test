import { defineConfig } from '@playwright/test';
import { APP_PORT, STUB_PORT } from './tests/e2e/ports';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${APP_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: 'node tests/e2e/stub-backend.mjs',
      url: `http://localhost:${STUB_PORT}/health`,
      env: { STUB_PORT: String(STUB_PORT) },
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: `npm run build && npm run start -- -p ${APP_PORT}`,
      url: `http://localhost:${APP_PORT}`,
      env: { API_BASE_URL: `http://localhost:${STUB_PORT}` },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
