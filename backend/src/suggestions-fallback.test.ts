import { Writable } from "node:stream";

import { describe, expect, it } from "vitest";

import { LlmProviderError, type LlmFailureReason, type LlmResult } from "./llm/llm-provider.js";
import { createUnconfiguredProvider } from "./llm/unconfigured-provider.js";
import { fallbackSuggestions } from "./suggestions/fallback.js";
import { fakeLlm, textResult, textsOf, threeSuggestions } from "./test/fake-llm.js";
import { authHeaders, buildTestApp } from "./test/test-app.js";

const fastPolicy = { attemptTimeoutMs: 50, totalBudgetMs: 500, retryDelayMs: 0 };
const SECRET_DETAIL = "upstream said: sk-internal-detail";

function captureLogs() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  return { logger: { level: "warn", stream }, lines };
}

function failWith(reason: LlmFailureReason) {
  return (): LlmResult => {
    throw new LlmProviderError(reason, SECRET_DETAIL);
  };
}

/** Never answers on its own; settles only when the service aborts it. */
function hang(_prompt: unknown, signal?: AbortSignal) {
  return new Promise<LlmResult>((_, reject) => {
    signal?.addEventListener("abort", () => reject(new Error("aborted")));
  });
}

async function suggest(respond: Parameters<typeof fakeLlm>[0], occasion = "Birthday") {
  const { llm, calls } = fakeLlm(respond);
  const { logger, lines } = captureLogs();
  const app = buildTestApp({ llm, logger, llmCallPolicy: fastPolicy });
  const response = await app.inject({
    method: "POST",
    url: "/v1/suggestions",
    headers: authHeaders,
    payload: { occasion, relationship: "Friend" },
  });
  return { response, calls, logs: lines.join("") };
}

describe("POST /v1/suggestions when the LLM fails", () => {
  const failures: [string, Parameters<typeof fakeLlm>[0]][] = [
    ["a timeout", hang],
    ["a rate limit (429)", failWith("rate_limited")],
    ["a server error (5xx)", failWith("server_error")],
    ["a network error", failWith("network")],
    ["an auth error (401/403)", failWith("auth")],
    ["an incomplete response", failWith("incomplete")],
    ["a refusal", () => ({ kind: "refusal", refusal: SECRET_DETAIL })],
    ["output that is not JSON", () => ({ kind: "text", text: "Sure! Here you go" })],
    ["output with two suggestions", () => textResult({ suggestions: ["One.", "Two."] })],
    [
      "a suggestion over 200 characters",
      () => textResult({ suggestions: ["a".repeat(201), "b", "c"] }),
    ],
    [
      "an unexpected error",
      () => {
        throw new TypeError(SECRET_DETAIL);
      },
    ],
  ];

  it.each(failures)(
    "serves fallback suggestions on %s, without leaking details",
    async (_, respond) => {
      const { response, logs } = await suggest(respond);

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        suggestions: fallbackSuggestions("Birthday"),
        source: "fallback",
      });
      expect(response.body).not.toContain("sk-internal-detail");
      expect(logs).toContain("LLM failed; serving fallback");
    },
  );

  it("serves fallback suggestions when no API key is configured, without retrying", async () => {
    const { logger, lines } = captureLogs();
    const app = buildTestApp({ llm: createUnconfiguredProvider(), logger });

    const response = await app.inject({
      method: "POST",
      url: "/v1/suggestions",
      headers: authHeaders,
      payload: { occasion: "Birthday", relationship: "Friend" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      suggestions: fallbackSuggestions("Birthday"),
      source: "fallback",
    });
    expect(lines.join("")).toContain('"reason":"not_configured"');
    expect(lines.join("")).not.toContain("retrying");
  });

  it("uses generic fallback suggestions for an occasion without templates", async () => {
    const { response } = await suggest(failWith("server_error"), "Retirement party");

    expect(response.json()).toEqual({
      suggestions: fallbackSuggestions("anything else"),
      source: "fallback",
    });
  });

  it.each([
    ["a timeout", (attempt: number) => (attempt === 1 ? "hang" : "ok")],
    ["a rate limit", (attempt: number) => (attempt === 1 ? "rate_limited" : "ok")],
    ["a server error", (attempt: number) => (attempt === 1 ? "server_error" : "ok")],
  ] as const)("retries once after %s and returns the LLM answer", async (_, plan) => {
    let attempt = 0;
    const { response, calls } = await suggest((prompt) => {
      attempt++;
      const step = plan(attempt);
      if (step === "ok") return textResult({ suggestions: threeSuggestions });
      if (step === "hang") return hang(prompt, undefined);
      throw new LlmProviderError(step, "transient");
    });

    expect(calls).toHaveLength(2);
    expect(response.json()).toMatchObject({ source: "llm" });
    expect(textsOf(response.json())).toEqual(threeSuggestions);
  });

  it("retries at most once", async () => {
    const { response, calls } = await suggest(failWith("server_error"));

    expect(calls).toHaveLength(2);
    expect(response.json()).toMatchObject({ source: "fallback" });
  });

  it.each([
    ["an auth error", failWith("auth")],
    ["a network error", failWith("network")],
    ["a refusal", (): LlmResult => ({ kind: "refusal", refusal: "no" })],
    ["invalid output", (): LlmResult => ({ kind: "text", text: "not json" })],
  ] as const)("does not retry after %s", async (_, respond) => {
    const { calls } = await suggest(respond);

    expect(calls).toHaveLength(1);
  });

  it("does not retry when the total time budget is spent", async () => {
    const { llm, calls } = fakeLlm(hang);
    const app = buildTestApp({
      llm,
      llmCallPolicy: { attemptTimeoutMs: 50, totalBudgetMs: 50, retryDelayMs: 10 },
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/suggestions",
      headers: authHeaders,
      payload: { occasion: "Birthday", relationship: "Friend" },
    });

    expect(calls).toHaveLength(1);
    expect(response.json()).toMatchObject({ source: "fallback" });
  });
});
