import { buildApp, type AppOptions } from "../app.js";

export const TEST_API_KEY = "test-api-key-0123456789";
export const authHeaders = { "x-api-key": TEST_API_KEY };

/** The app with the test secret and a limit high enough to stay out of the way. */
export function buildTestApp(options: Omit<AppOptions, "apiKey">) {
  return buildApp({
    apiKey: TEST_API_KEY,
    rateLimitPolicy: { max: 1_000, timeWindowMs: 60_000 },
    ...options,
  });
}
