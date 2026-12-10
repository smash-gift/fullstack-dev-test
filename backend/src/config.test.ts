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

  it("still requires the internal API key", () => {
    expect(() => loadConfig({})).toThrow(/INTERNAL_API_KEY/);
  });
});
