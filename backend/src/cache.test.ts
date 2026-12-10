import { describe, expect, it } from "vitest";

import { LlmProviderError } from "./llm/llm-provider.js";
import { fakeLlm, textResult, threeSuggestions } from "./test/fake-llm.js";
import { authHeaders, buildTestApp } from "./test/test-app.js";

const HOUR = 60 * 60 * 1000;

function setup(
  respond: Parameters<typeof fakeLlm>[0] = () => textResult({ suggestions: threeSuggestions }),
) {
  let now = 0;
  const fake = fakeLlm(respond);
  const app = buildTestApp({
    llm: fake.llm,
    clock: () => now,
    cachePolicy: { ttlMs: HOUR, maxEntries: 2 },
    llmCallPolicy: { attemptTimeoutMs: 50, totalBudgetMs: 100, retryDelayMs: 0 },
  });
  const ask = (occasion: string, relationship = "Friend") =>
    app.inject({
      method: "POST",
      url: "/v1/suggestions",
      headers: authHeaders,
      payload: { occasion, relationship },
    });
  return {
    ask,
    calls: fake.calls,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe("suggestion cache", () => {
  it("answers a repeated request without calling the LLM again", async () => {
    const { ask, calls } = setup();

    const first = await ask("Birthday");
    const second = await ask("Birthday");

    expect(calls).toHaveLength(1);
    expect(second.json()).toEqual(first.json());
    expect(second.json()).toEqual({ suggestions: threeSuggestions, source: "llm" });
  });

  it("treats different casing and spacing as the same request", async () => {
    const { ask, calls } = setup();

    await ask("Thank you", "Colleague");
    await ask("  thank   YOU ", "colleague");

    expect(calls).toHaveLength(1);
  });

  it("keeps different requests apart", async () => {
    const { ask, calls } = setup();

    await ask("Birthday", "Friend");
    await ask("Birthday", "Parent");

    expect(calls).toHaveLength(2);
  });

  it("asks the LLM again once the entry is older than the TTL", async () => {
    const { ask, calls, advance } = setup();

    await ask("Birthday");
    advance(HOUR - 1);
    await ask("Birthday");
    advance(1);
    await ask("Birthday");

    expect(calls).toHaveLength(2);
  });

  it("never caches a fallback, so the next request asks the LLM again", async () => {
    let failing = true;
    const { ask, calls } = setup(() => {
      if (failing) throw new LlmProviderError("auth", "down");
      return textResult({ suggestions: threeSuggestions });
    });

    const first = await ask("Birthday");
    failing = false;
    const second = await ask("Birthday");

    expect(first.json()).toMatchObject({ source: "fallback" });
    expect(second.json()).toEqual({ suggestions: threeSuggestions, source: "llm" });
    expect(calls).toHaveLength(2);
  });

  it("drops the least recently used entry past the size cap", async () => {
    const { ask, calls } = setup();

    await ask("Birthday"); // cache: Birthday
    await ask("Wedding"); // cache: Birthday, Wedding
    await ask("Birthday"); // hit; Birthday becomes most recent
    await ask("Graduation"); // cap 2: drops Wedding
    expect(calls).toHaveLength(3);

    await ask("Birthday"); // still cached
    expect(calls).toHaveLength(3);
    await ask("Wedding"); // evicted, asks again
    expect(calls).toHaveLength(4);
  });
});
