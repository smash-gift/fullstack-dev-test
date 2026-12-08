import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeClock } from "../../test/helpers/fake-clock.js";
import {
  fail,
  FakeLlmProvider,
  hang,
  succeed,
  type ScriptedCall,
} from "../../test/helpers/fake-llm-provider.js";
import type { LlmFailure } from "../domain/llm-failure.js";
import { callLlm, type FailedAttempt } from "./llm-call-policy.js";

const input = { occasion: "Birthday", relationship: "Friend" };
const ok = succeed(["a", "b"]);

let clock: FakeClock;
let failures: FailedAttempt[];

beforeEach(() => {
  vi.useFakeTimers();
  clock = new FakeClock(1000);
  failures = [];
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

/** Answers after `ms` of both fake time sources, ignoring the signal. */
const after =
  (ms: number, result: Awaited<ReturnType<FakeLlmProvider["generate"]>>): ScriptedCall =>
  () =>
    new Promise((resolve) =>
      setTimeout(() => {
        resolve(result);
      }, ms),
    );

const ignoresAbort: ScriptedCall = () => new Promise(() => {});

function start(llm: FakeLlmProvider, { deadlineMs = 8000, random = 0.5 } = {}) {
  let settled = false;
  const promise = callLlm({
    llm,
    input,
    clock,
    random: { next: () => random },
    timeoutMs: 4000,
    deadlineAt: clock.now() + deadlineMs,
    onFailure: (attempt) => failures.push(attempt),
  }).finally(() => {
    settled = true;
  });
  promise.catch(() => {});
  return { promise, settled: () => settled };
}

describe("callLlm", () => {
  it("returns a success after one attempt", async () => {
    const llm = new FakeLlmProvider(ok);
    await expect(start(llm).promise).resolves.toMatchObject({ result: ok, attempts: 1 });
    expect(llm.calls[0]?.input).toEqual(input);
    expect(failures).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each<[string, ScriptedCall]>([
    ["honors the signal", hang],
    ["ignores the signal", ignoresAbort],
  ])("times out at 4000 ms, aborts and retries at once when the provider %s", async (_l, call) => {
    const llm = new FakeLlmProvider(call, call);
    const run = start(llm);
    await advance(3999);
    expect(llm.calls).toHaveLength(1);
    await advance(1);
    expect(llm.calls).toHaveLength(2);
    expect(llm.calls[0]?.signal.aborted).toBe(true);
    expect(llm.calls[1]?.signal.aborted).toBe(false);
    await advance(3999);
    expect(run.settled()).toBe(false);
    await advance(1);
    await expect(run.promise).resolves.toMatchObject({
      result: fail({ kind: "timeout" }),
      attempts: 2,
    });
    expect(llm.calls).toHaveLength(2);
    expect(failures).toEqual(
      [1, 2].map((attempt) => ({ failure: { kind: "timeout" }, attempt, latencyMs: 4000 })),
    );
    expect(vi.getTimerCount()).toBe(0);
  });

  it("returns the messages when the retry after a timeout succeeds", async () => {
    const llm = new FakeLlmProvider(hang, after(1500, ok));
    const run = start(llm);
    await advance(4000);
    await advance(1500);
    await expect(run.promise).resolves.toMatchObject({ result: ok, attempts: 2 });
  });

  it("gives the retry after a timeout all the remaining time, beyond 4000 ms", async () => {
    const run = start(new FakeLlmProvider(ignoresAbort, ignoresAbort), { deadlineMs: 9500 });
    await advance(4000);
    await advance(5499);
    expect(run.settled()).toBe(false);
    await advance(1);
    await expect(run.promise).resolves.toMatchObject({ attempts: 2 });
  });

  it.each<[number, number]>([
    [7000, 2],
    [6999, 1],
  ])("with a %i ms deadline makes %i attempts on timeouts", async (deadlineMs, attempts) => {
    const llm = new FakeLlmProvider(ignoresAbort, ignoresAbort);
    const run = start(llm, { deadlineMs });
    await advance(4000);
    await advance(deadlineMs - 4000);
    await expect(run.promise).resolves.toMatchObject({ attempts });
    expect(llm.calls).toHaveLength(attempts);
  });

  it("does not retry a timeout that follows another retry", async () => {
    const llm = new FakeLlmProvider(fail({ kind: "unavailable" }), fail({ kind: "timeout" }));
    const run = start(llm);
    await advance(300);
    await expect(run.promise).resolves.toMatchObject({ attempts: 2 });
    expect(llm.calls).toHaveLength(2);
  });

  it("does not retry another failure that follows a timeout retry", async () => {
    const llm = new FakeLlmProvider(fail({ kind: "timeout" }), fail({ kind: "unavailable" }));
    await expect(start(llm).promise).resolves.toMatchObject({
      result: fail({ kind: "unavailable" }),
      attempts: 2,
    });
    expect(llm.calls).toHaveLength(2);
  });

  it("reports a timeout even if the provider maps the abort to another failure", async () => {
    const llm = new FakeLlmProvider(
      (_i, signal) =>
        new Promise((resolve) =>
          signal.addEventListener("abort", () => resolve(fail({ kind: "unavailable" }))),
        ),
      ok,
    );
    const run = start(llm);
    await advance(4000);
    await expect(run.promise).resolves.toMatchObject({ result: ok, attempts: 2 });
    expect(failures[0]?.failure).toEqual({ kind: "timeout" });
  });

  it.each<[number, number]>([
    [0, 250],
    [0.5, 300],
    [0.999, 350],
  ])("retries unavailable once, with jitter %f after about %i ms", async (random, delay) => {
    const llm = new FakeLlmProvider(fail({ kind: "unavailable", status: 503 }), ok);
    const run = start(llm, { random });
    await advance(delay - 1);
    expect(llm.calls).toHaveLength(1);
    await advance(1);
    await expect(run.promise).resolves.toMatchObject({ result: ok, attempts: 2 });
    expect(failures).toEqual([
      { failure: { kind: "unavailable", status: 503 }, attempt: 1, latencyMs: 0 },
    ]);
  });

  it("retries only once", async () => {
    const failure = fail({ kind: "unavailable" });
    const llm = new FakeLlmProvider(failure, failure);
    const run = start(llm);
    await advance(300);
    await expect(run.promise).resolves.toMatchObject({ result: failure, attempts: 2 });
    expect(failures.map((f) => f.attempt)).toEqual([1, 2]);
  });

  it("retries rate_limited after retryAfterMs when it is at most 1000 ms", async () => {
    const llm = new FakeLlmProvider(fail({ kind: "rate_limited", retryAfterMs: 1000 }), ok);
    const run = start(llm);
    await advance(999);
    expect(llm.calls).toHaveLength(1);
    await advance(1);
    await expect(run.promise).resolves.toMatchObject({ result: ok, attempts: 2 });
  });

  it.each<LlmFailure>([
    { kind: "rate_limited" },
    { kind: "rate_limited", retryAfterMs: 1001 },
    { kind: "config", status: 401 },
    { kind: "blocked" },
    { kind: "truncated" },
    { kind: "invalid_output" },
  ])("does not retry %j", async (failure) => {
    const llm = new FakeLlmProvider(fail(failure));
    await expect(start(llm).promise).resolves.toMatchObject({
      result: fail(failure),
      attempts: 1,
    });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("retries when exactly 1000 ms would remain, with that as the second timeout", async () => {
    const llm = new FakeLlmProvider(after(3000, fail({ kind: "unavailable" })), ignoresAbort);
    const run = start(llm, { deadlineMs: 4300 });
    await advance(3000);
    await advance(300);
    expect(llm.calls).toHaveLength(2);
    await advance(999);
    expect(run.settled()).toBe(false);
    await advance(1);
    await expect(run.promise).resolves.toMatchObject({
      result: fail({ kind: "timeout" }),
      attempts: 2,
    });
  });

  it("does not retry when less than 1000 ms would remain", async () => {
    const llm = new FakeLlmProvider(after(3000, fail({ kind: "unavailable" })));
    const run = start(llm, { deadlineMs: 4299 });
    await advance(3000);
    await expect(run.promise).resolves.toMatchObject({ attempts: 1 });
  });

  it("caps the first attempt at the remaining deadline", async () => {
    const run = start(new FakeLlmProvider(ignoresAbort), { deadlineMs: 1500 });
    await advance(1500);
    await expect(run.promise).resolves.toMatchObject({ result: fail({ kind: "timeout" }) });
  });

  it("does not call the provider when the deadline has already passed", async () => {
    const llm = new FakeLlmProvider();
    await expect(start(llm, { deadlineMs: 0 }).promise).resolves.toMatchObject({
      result: fail({ kind: "timeout" }),
      attempts: 0,
    });
    expect(llm.calls).toHaveLength(0);
  });

  it("lets a thrown bug propagate", async () => {
    const llm = new FakeLlmProvider(async () => {
      throw new TypeError("boom");
    });
    await expect(start(llm).promise).rejects.toThrow("boom");
    expect(vi.getTimerCount()).toBe(0);
  });
});
