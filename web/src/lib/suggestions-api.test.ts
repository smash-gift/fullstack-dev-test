import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { requestSuggestionHistory, requestSuggestions } from "./suggestions-api.ts";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("requestSuggestions returns validated suggestions", async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ suggestions: ["Oi", "Olá"], source: "llm" }), { status: 200 });
  const result = await requestSuggestions({ occasion: "Natal", relationship: "Amigo" }, undefined);
  assert.deepEqual(result, { suggestions: ["Oi", "Olá"], source: "llm" });
});

test("requestSuggestions maps rate limit and invalid payload", async () => {
  globalThis.fetch = async () => new Response("{}", { status: 429 });
  await assert.rejects(() => requestSuggestions({ occasion: "Natal", relationship: "Amigo" }, undefined), /Muitas solicita/);

  globalThis.fetch = async () => new Response(JSON.stringify({ nope: true }), { status: 200 });
  await assert.rejects(() => requestSuggestions({ occasion: "Natal", relationship: "Amigo" }, undefined), /resposta inesperada/);
});

test("requestSuggestionHistory validates payload and auth errors", async () => {
  globalThis.fetch = async () => new Response("{}", { status: 401 });
  await assert.rejects(() => requestSuggestionHistory(), /não autorizado/);

  globalThis.fetch = async () => new Response(JSON.stringify({ history: [{ id: "1", occasion: "Natal", relationship: "Amigo", message: "Oi", source: "llm", createdAt: "2026-01-01T00:00:00.000Z" }] }), { status: 200 });
  const history = await requestSuggestionHistory();
  assert.equal(history.length, 1);
  assert.equal(history[0].message, "Oi");
});


test("requestSuggestionHistory sends bearer token when configured", async () => {
  const original = process.env.NEXT_PUBLIC_HISTORY_TOKEN;
  process.env.NEXT_PUBLIC_HISTORY_TOKEN = "secret";
  let auth = "";
  globalThis.fetch = async (_input, init) => {
    const headers = new Headers(init?.headers);
    auth = headers.get("Authorization") || "";
    return new Response(JSON.stringify({ history: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    await requestSuggestionHistory();
    assert.equal(auth, "Bearer secret");
  } finally {
    if (original === undefined) delete process.env.NEXT_PUBLIC_HISTORY_TOKEN;
    else process.env.NEXT_PUBLIC_HISTORY_TOKEN = original;
  }
});
