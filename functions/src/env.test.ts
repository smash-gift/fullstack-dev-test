import { describe, expect, it } from "vitest";
import { applyEnvText } from "./env";

describe("local secret file", () => {
  it("reads GEMINI_API_KEY and does not replace a value that is already set", () => {
    const env: NodeJS.ProcessEnv = { GEMINI_API_KEY: "already" };
    applyEnvText('GEMINI_API_KEY="from-file"\nOTHER=1\n# comment\n', env);
    expect(env.GEMINI_API_KEY).toBe("already");
    expect(env.OTHER).toBe("1");
  });

  it("fills an empty key from the file", () => {
    const env: NodeJS.ProcessEnv = {};
    applyEnvText("GEMINI_API_KEY=from-file\n", env);
    expect(env.GEMINI_API_KEY).toBe("from-file");
  });
});
