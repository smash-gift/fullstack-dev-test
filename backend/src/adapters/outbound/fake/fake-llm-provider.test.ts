import { describe, expect, it } from "vitest";
import { createFakeLlmProvider } from "./fake-llm-provider.js";

const generate = (occasion: string, relationship: string) =>
  createFakeLlmProvider().generate(
    { occasion, relationship },
    { signal: new AbortController().signal },
  );

describe("createFakeLlmProvider", () => {
  it("returns 3 distinct messages that pass the message rules", async () => {
    const result = await generate("Birthday", "Friend");
    if (!result.ok) throw new Error("expected success");
    expect(new Set(result.value).size).toBe(3);
    for (const message of result.value) {
      expect(message.length).toBeGreaterThanOrEqual(10);
      expect(message.length).toBeLessThanOrEqual(180);
      const sentences = message.match(/[.!?](?= |$)/g)?.length ?? 0;
      expect(sentences).toBeGreaterThanOrEqual(1);
      expect(sentences).toBeLessThanOrEqual(2);
      expect(message).not.toMatch(/[[\]{}<>#*`]/);
    }
  });

  it("is deterministic and returns a fresh array each time", async () => {
    const first = await generate("Birthday", "Friend");
    if (first.ok) first.value.pop();
    const second = await generate("Birthday", "Friend");
    expect(second.ok && second.value).toHaveLength(3);
    expect(await generate("Wedding", "Colleague")).toEqual(second);
  });
});
