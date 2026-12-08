import { describe, expect, it } from "vitest";
import { loadEnv } from "./env.js";

const base = { REDIS_URL: "redis://localhost:6379" };

describe("loadEnv", () => {
  it("applies the SPEC §12 defaults", () => {
    const env = loadEnv(base);
    expect(env).toEqual({
      GEMINI_API_KEY: undefined,
      LLM_PROVIDER: "gemini",
      LLM_MODEL: "gemini-3.5-flash-lite",
      LLM_TIMEOUT_MS: 4000,
      REQUEST_DEADLINE_MS: 8000,
      REDIS_URL: "redis://localhost:6379",
      RATE_LIMIT_PER_MINUTE: 10,
      POOL_SIZE: 9,
      POOL_TTL_SECONDS: 604800,
      APP_ENV: "production",
      PORT: 4000,
    });
  });

  it("coerces numeric variables from strings", () => {
    const env = loadEnv({ ...base, PORT: "5000", LLM_TIMEOUT_MS: "2500", POOL_SIZE: "3" });
    expect(env.PORT).toBe(5000);
    expect(env.LLM_TIMEOUT_MS).toBe(2500);
    expect(env.POOL_SIZE).toBe(3);
  });

  it("fails fast when REDIS_URL is missing", () => {
    expect(() => loadEnv({})).toThrow(/REDIS_URL/);
  });

  it("rejects a non-numeric or non-positive number", () => {
    expect(() => loadEnv({ ...base, PORT: "abc" })).toThrow(/PORT/);
    expect(() => loadEnv({ ...base, RATE_LIMIT_PER_MINUTE: "0" })).toThrow(/RATE_LIMIT_PER_MINUTE/);
  });

  it("treats an empty GEMINI_API_KEY as missing", () => {
    expect(loadEnv({ ...base, GEMINI_API_KEY: "" }).GEMINI_API_KEY).toBeUndefined();
    expect(loadEnv({ ...base, GEMINI_API_KEY: "  " }).GEMINI_API_KEY).toBeUndefined();
  });

  it("refuses the fake LLM provider outside APP_ENV=test", () => {
    expect(() => loadEnv({ ...base, LLM_PROVIDER: "fake" })).toThrow(/LLM_PROVIDER/);
    expect(() => loadEnv({ ...base, LLM_PROVIDER: "fake", APP_ENV: "development" })).toThrow(
      /LLM_PROVIDER/,
    );
  });

  it("accepts the fake LLM provider with APP_ENV=test", () => {
    const env = loadEnv({ ...base, LLM_PROVIDER: "fake", APP_ENV: "test" });
    expect(env.LLM_PROVIDER).toBe("fake");
  });

  it("rejects an unknown LLM provider", () => {
    expect(() => loadEnv({ ...base, LLM_PROVIDER: "openai" })).toThrow(/LLM_PROVIDER/);
  });

  it("never includes the API key value in the error message", () => {
    const secret = "super-secret-key-value";
    try {
      loadEnv({ GEMINI_API_KEY: secret });
      expect.unreachable();
    } catch (error) {
      expect(String(error)).not.toContain(secret);
    }
  });
});
