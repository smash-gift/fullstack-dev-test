import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeClock } from "../../test/helpers/fake-clock.js";
import {
  fail,
  FakeLlmProvider,
  hang,
  succeed,
  type ScriptedCall,
} from "../../test/helpers/fake-llm-provider.js";
import { InMemorySuggestionPool } from "../../test/helpers/in-memory-suggestion-pool.js";
import { seededRandom } from "../../test/helpers/seeded-random.js";
import { silentLogger } from "../../test/helpers/silent-logger.js";
import { FALLBACK_CATALOG } from "../domain/fallback.js";
import type { LlmFailure } from "../domain/llm-failure.js";
import { createGenerateSuggestions } from "./generate-suggestions.js";
import type { SuggestionPool } from "./ports/suggestion-pool.js";

const KEY = "pool:test-model:v1:birthday:friend";
const input = {
  occasion: "Birthday",
  relationship: "Friend",
  regenerate: false,
  requestId: "req-1",
};
const batch = (n: number) => [
  `Wishing you joy, take ${n}.`,
  `Have a lovely day, take ${n}.`,
  `Cheers to you, take ${n}!`,
];

let clock: FakeClock;
let pool: InMemorySuggestionPool;
let logger: ReturnType<typeof silentLogger>;

beforeEach(() => {
  vi.useFakeTimers();
  clock = new FakeClock();
  pool = new InMemorySuggestionPool();
  logger = silentLogger();
});
afterEach(() => {
  vi.useRealTimers();
});

async function advance(ms: number): Promise<void> {
  // Let pending promise chains read the clock before it moves.
  await vi.advanceTimersByTimeAsync(0);
  clock.advance(ms);
  await vi.advanceTimersByTimeAsync(ms);
}

function setup(
  script: ScriptedCall[],
  suggestionPool: SuggestionPool = pool,
  random = seededRandom(5),
) {
  const llm = new FakeLlmProvider(...script);
  const generate = createGenerateSuggestions({
    llm,
    pool: suggestionPool,
    clock,
    random,
    logger,
    config: {
      model: "test-model",
      promptVersion: "v1",
      llmTimeoutMs: 4000,
      requestDeadlineMs: 8000,
      poolSize: 9,
      poolTtlSeconds: 604800,
    },
  });
  return { llm, generate };
}

const entries = (msg: string) =>
  logger.records.filter((r) => (r.entry as { msg?: string }).msg === msg);

function expectBirthdayFallback(output: { result: object; cache: string }) {
  expect(output.cache).toBe("MISS");
  expect(output.result).toEqual({
    source: "fallback",
    category: "birthday",
    suggestions: expect.any(Array),
  });
  const { suggestions } = output.result as { suggestions: string[] };
  expect(suggestions).toHaveLength(3);
  expect(FALLBACK_CATALOG.birthday).toEqual(expect.arrayContaining(suggestions));
}

describe("pipeline", () => {
  it("returns the LLM messages, passing only occasion and relationship", async () => {
    const { llm, generate } = setup([succeed(batch(1))]);
    await expect(generate(input)).resolves.toEqual({
      result: { source: "llm", suggestions: batch(1) },
      cache: "MISS",
    });
    expect(llm.calls[0]?.input).toStrictEqual({ occasion: "Birthday", relationship: "Friend" });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("filters long, duplicate and placeholder messages and strips quotes", async () => {
    const [a, b] = batch(1) as [string, string, string];
    const { generate } = setup([
      succeed([`"${a}"`, "x".repeat(181), a.toUpperCase(), "Happy day, [Name]!", b]),
    ]);
    await expect(generate(input)).resolves.toMatchObject({
      result: { source: "llm", suggestions: [a, b] },
    });
  });

  it("keeps at most 3 messages and stores only those", async () => {
    const { generate } = setup([succeed([...batch(1), ...batch(2)])]);
    const { result } = await generate(input);
    expect(result.suggestions).toEqual(batch(1));
    expect([...(pool.sets.get(KEY) ?? [])]).toEqual(batch(1));
  });

  it("falls back when fewer than 2 messages survive the filter", async () => {
    const { generate } = setup([succeed([batch(1)[0] as string, "Hi [Name]!", "short"])]);
    expectBirthdayFallback(await generate(input));
    expect(pool.sets.size).toBe(0);
    expect(entries("llm failure")).toEqual([
      {
        level: "warn",
        entry: expect.objectContaining({
          kind: "invalid_output",
          attempts: 1,
          promptVersion: "v1",
          requestId: "req-1",
        }),
      },
    ]);
  });
});

describe("failure policy", () => {
  it.each<LlmFailure>([
    { kind: "rate_limited" },
    { kind: "config" },
    { kind: "config", status: 403 },
    { kind: "blocked" },
    { kind: "truncated" },
    { kind: "invalid_output" },
  ])("serves a fallback with no technical detail for %j", async (failure) => {
    const { llm, generate } = setup([fail(failure)]);
    expectBirthdayFallback(await generate(input));
    expect(llm.calls).toHaveLength(1);
    expect(pool.sets.size).toBe(0);
  });

  it("serves a fallback after retrying a 5xx once, logging both attempts", async () => {
    const failure = fail({ kind: "unavailable", status: 503 });
    const { llm, generate } = setup([failure, failure]);
    const pending = generate(input);
    await advance(400);
    expectBirthdayFallback(await pending);
    expect(llm.calls).toHaveLength(2);
    expect(entries("llm failure").map((r) => r.entry)).toEqual(
      [1, 2].map((attempts) => ({
        msg: "llm failure",
        requestId: "req-1",
        promptVersion: "v1",
        kind: "unavailable",
        status: 503,
        latencyMs: 0,
        attempts,
      })),
    );
  });

  it("serves the LLM messages when the retry succeeds", async () => {
    const { generate } = setup([fail({ kind: "unavailable" }), succeed(batch(1))]);
    const pending = generate(input);
    await advance(400);
    await expect(pending).resolves.toMatchObject({ result: { source: "llm" } });
  });

  it.each<[string, ScriptedCall]>([
    ["honors the signal", hang],
    ["ignores the signal", () => new Promise(() => {})],
  ])("serves a fallback on timeout when the provider %s", async (_label, call) => {
    const { llm, generate } = setup([call]);
    const pending = generate(input);
    await advance(4000);
    expectBirthdayFallback(await pending);
    expect(llm.calls).toHaveLength(1);
    expect(entries("llm failure")[0]?.entry).toMatchObject({ kind: "timeout", latencyMs: 4000 });
  });

  it("logs config failures at error level", async () => {
    const { generate } = setup([fail({ kind: "config", status: 401 })]);
    await generate(input);
    expect(entries("llm failure")[0]).toMatchObject({ level: "error", entry: { status: 401 } });
  });

  it("answers within the request deadline, counting time spent on the pool", async () => {
    const slowPool: SuggestionPool = {
      size: () => new Promise((resolve) => setTimeout(() => resolve(0), 400)),
      sample: (key, count) => pool.sample(key, count),
      add: (key, messages, ttl) => pool.add(key, messages, ttl),
    };
    const stuck: ScriptedCall = () => new Promise(() => {});
    const failsLate: ScriptedCall = () =>
      new Promise((resolve) => setTimeout(() => resolve(fail({ kind: "unavailable" })), 3900));
    const { llm, generate } = setup([failsLate, stuck], slowPool, {
      next: () => 0.5, // a 300 ms backoff
    });
    let done = false;
    const pending = generate(input).finally(() => {
      done = true;
    });
    await advance(400);
    await advance(3900);
    await advance(300);
    expect(llm.calls).toHaveLength(2);
    await advance(3399);
    expect(done).toBe(false);
    await advance(1);
    expect(done).toBe(true);
    expectBirthdayFallback(await pending);
    expect(clock.now()).toBe(8000);
  });

  it("propagates a thrown exception from the provider", async () => {
    const { generate } = setup([
      async () => {
        throw new TypeError("bug");
      },
    ]);
    await expect(generate(input)).rejects.toThrow("bug");
  });
});

describe("message pool", () => {
  it("builds the key from model, prompt version and lowercased inputs", async () => {
    const { generate } = setup([succeed(batch(1))]);
    await generate({ ...input, occasion: "  New   BABY ", relationship: "Best Friend" });
    expect([...pool.sets.keys()]).toEqual(["pool:test-model:v1:new baby:best friend"]);
    expect(pool.ttls.get("pool:test-model:v1:new baby:best friend")).toBe(604800);
  });

  it("grows to 9, then serves 3 distinct members without calling the LLM", async () => {
    const { llm, generate } = setup([1, 2, 3].map((n) => succeed(batch(n))));
    for (const size of [3, 6, 9]) {
      await expect(generate(input)).resolves.toMatchObject({ cache: "MISS" });
      expect(await pool.size(KEY)).toBe(size);
    }
    for (const regenerate of [false, true]) {
      const { result, cache } = await generate({ ...input, regenerate });
      expect(cache).toBe("HIT");
      expect(result.source).toBe("llm");
      expect(new Set(result.suggestions).size).toBe(3);
      expect([...(pool.sets.get(KEY) ?? [])]).toEqual(expect.arrayContaining(result.suggestions));
    }
    expect(llm.calls).toHaveLength(3);
    expect(entries("pool miss")).toHaveLength(3);
    expect(entries("pool hit")).toEqual(
      Array(2).fill({ level: "info", entry: { msg: "pool hit", requestId: "req-1" } }),
    );
  });

  it("never stores fallback messages", async () => {
    const { generate } = setup([fail({ kind: "blocked" })]);
    await generate(input);
    expect(pool.sets.size).toBe(0);
  });

  it("goes straight to the LLM when the pool is down", async () => {
    pool.error = new Error("redis down");
    const { llm, generate } = setup([succeed(batch(1))]);
    await expect(generate(input)).resolves.toEqual({
      result: { source: "llm", suggestions: batch(1) },
      cache: "MISS",
    });
    expect(llm.calls).toHaveLength(1);
    expect(entries("pool error").map((r) => [r.level, r.entry])).toEqual(
      ["read", "write"].map((operation) => [
        "warn",
        expect.objectContaining({ operation, requestId: "req-1" }),
      ]),
    );
  });

  it("does not wait for a pool that never answers", async () => {
    const never = () => new Promise<never>(() => {});
    const { generate } = setup([succeed(batch(1))], { size: never, sample: never, add: never });
    const pending = generate(input);
    await advance(500);
    await advance(500);
    await expect(pending).resolves.toMatchObject({ result: { source: "llm" }, cache: "MISS" });
  });

  it("stores messages that arrive right at the deadline, without delaying the answer", async () => {
    const slowWrites: SuggestionPool = {
      size: (key) => pool.size(key),
      sample: (key, count) => pool.sample(key, count),
      add: (key, messages, ttl) =>
        new Promise((resolve) => setTimeout(() => resolve(pool.add(key, messages, ttl)), 50)),
    };
    const failsAt =
      (ms: number): ScriptedCall =>
      () =>
        new Promise((resolve) => setTimeout(() => resolve(fail({ kind: "unavailable" })), ms));
    const succeedsAt =
      (ms: number): ScriptedCall =>
      () =>
        new Promise((resolve) => setTimeout(() => resolve(succeed(batch(1))), ms));
    const { llm, generate } = setup([failsAt(3900), succeedsAt(3790)], slowWrites, {
      next: () => 0.5, // a 300 ms backoff
    });
    let done = false;
    const pending = generate(input).finally(() => {
      done = true;
    });
    await advance(3900);
    await advance(300);
    await advance(3790);
    expect(llm.calls).toHaveLength(2);
    expect(done).toBe(true);
    expect(clock.now()).toBe(7990);
    await expect(pending).resolves.toMatchObject({ result: { source: "llm" }, cache: "MISS" });

    await advance(50);
    expect(await pool.size(KEY)).toBe(3);
    expect(entries("pool error")).toHaveLength(0);
  });

  it("treats a full pool that yields too few members as a miss", async () => {
    const { generate } = setup([succeed(batch(1))], {
      size: async () => 9,
      sample: async () => [],
      add: async () => {},
    });
    await expect(generate(input)).resolves.toMatchObject({
      result: { suggestions: batch(1) },
      cache: "MISS",
    });
  });
});
