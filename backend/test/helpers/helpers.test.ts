import { describe, expect, it } from "vitest";
import { fail, FakeLlmProvider, hang, succeed } from "./fake-llm-provider.js";
import { InMemorySuggestionPool } from "./in-memory-suggestion-pool.js";
import { seededRandom } from "./seeded-random.js";

const input = { occasion: "Birthday", relationship: "Friend" };
const opts = () => ({ signal: new AbortController().signal });

describe("FakeLlmProvider", () => {
  it("returns the scripted results in order and rejects unscripted calls", async () => {
    const llm = new FakeLlmProvider(fail({ kind: "blocked" }), succeed(["a", "b"]));
    expect(await llm.generate(input, opts())).toEqual(fail({ kind: "blocked" }));
    expect(await llm.generate(input, opts())).toEqual(succeed(["a", "b"]));
    await expect(llm.generate(input, opts())).rejects.toThrow("unscripted call #3");
    expect(llm.calls).toHaveLength(3);
  });

  it("hangs until aborted", async () => {
    const controller = new AbortController();
    const pending = new FakeLlmProvider(hang).generate(input, { signal: controller.signal });
    controller.abort();
    expect(await pending).toEqual(fail({ kind: "timeout" }));
  });
});

describe("InMemorySuggestionPool", () => {
  it("dedupes, samples distinct members and keeps the first TTL", async () => {
    const pool = new InMemorySuggestionPool();
    await pool.add("k", ["a", "b"], 10);
    await pool.add("k", ["b", "c"], 99);
    expect(await pool.size("k")).toBe(3);
    expect((await pool.sample("k", 5)).sort()).toEqual(["a", "b", "c"]);
    expect(pool.ttls.get("k")).toBe(10);
  });
});

describe("seededRandom", () => {
  it("repeats the same sequence in [0, 1) for the same seed", () => {
    const take = () => {
      const random = seededRandom(42);
      return Array.from({ length: 20 }, () => random.next());
    };
    expect(take()).toEqual(take());
    expect(take().every((n) => n >= 0 && n < 1)).toBe(true);
  });
});
