import { describe, expect, it } from "vitest";

import { loadConfig } from "./config.js";

const required = { INTERNAL_API_KEY: "internal-key-0123456789" };

describe("loadConfig", () => {
  it("accepts a missing OpenAI key, so the app can run on fallback suggestions", () => {
    expect(loadConfig(required).openAiApiKey).toBeUndefined();
  });

  it("treats an empty OpenAI key as missing", () => {
    expect(loadConfig({ ...required, OPENAI_API_KEY: "  " }).openAiApiKey).toBeUndefined();
  });

  it("keeps a configured OpenAI key", () => {
    expect(loadConfig({ ...required, OPENAI_API_KEY: "sk-test" }).openAiApiKey).toBe("sk-test");
  });

  it("keeps the bank and the rate limit in memory without REDIS_URL", () => {
    expect(loadConfig(required).redisUrl).toBeUndefined();
    expect(loadConfig({ ...required, REDIS_URL: "" }).redisUrl).toBeUndefined();
  });

  it("accepts a Redis URL", () => {
    const config = loadConfig({ ...required, REDIS_URL: "redis://redis:6379" });
    expect(config.redisUrl).toBe("redis://redis:6379");
  });

  it("rejects a REDIS_URL that is not a Redis URL", () => {
    expect(() => loadConfig({ ...required, REDIS_URL: "http://redis:6379" })).toThrow(/REDIS_URL/);
  });

  it("still requires the internal API key", () => {
    expect(() => loadConfig({})).toThrow(/INTERNAL_API_KEY/);
  });
});
