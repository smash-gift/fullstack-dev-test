import { delay, http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createGeminiLlmProvider } from "./gemini-llm-provider.js";
import { SYSTEM_INSTRUCTION } from "./prompt.js";

const API = "https://generativelanguage.googleapis.com/*";
const KEY = "test-key-do-not-leak";
const MODEL = "gemini-test-model";
const input = { occasion: "Birthday", relationship: "Friend" };
const messages = ["Happy birthday to you.", "Have a wonderful year ahead."];

const server = setupServer();
let requests: Request[] = [];

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
  server.events.on("request:start", ({ request }) => void requests.push(request.clone()));
});
afterEach(() => {
  server.resetHandlers();
  requests = [];
  vi.restoreAllMocks();
});
afterAll(() => server.close());

const reply = (body: object, status = 200) =>
  server.use(http.post(API, () => HttpResponse.json(body, { status })));

const candidate = (text: string, finishReason = "STOP") => ({
  candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason }],
});

const apiError = (code: number, details?: object[]) => ({
  error: { code, message: "provider says no", status: "SOME_STATUS", details },
});

const generate = (signal = new AbortController().signal) =>
  createGeminiLlmProvider({ apiKey: KEY, model: MODEL }).generate(input, { signal });

describe("createGeminiLlmProvider: request", () => {
  it("sends the configured model, prompt, JSON schema, thinking level and token limit", async () => {
    reply(candidate(JSON.stringify({ suggestions: messages })));
    await generate();

    const request = requests[0]!;
    expect(request.url).toContain(`/models/${MODEL}:generateContent`);
    expect(request.url).not.toContain(KEY);
    expect(request.headers.get("x-goog-api-key")).toBe(KEY);

    const body = await request.json();
    expect(body).toMatchObject({
      systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
      contents: [
        { parts: [{ text: "<occasion>Birthday</occasion>\n<relationship>Friend</relationship>" }] },
      ],
    });
    expect(body).toMatchObject({
      generationConfig: {
        responseMimeType: "application/json",
        maxOutputTokens: 512,
        thinkingConfig: { thinkingLevel: "MINIMAL" },
        responseJsonSchema: {
          type: "object",
          required: ["suggestions"],
          properties: {
            suggestions: { type: "array", minItems: 2, maxItems: 3, items: { type: "string" } },
          },
        },
      },
    });
    expect(body).not.toHaveProperty("generationConfig.temperature");
  });
});

describe("createGeminiLlmProvider: response", () => {
  it("returns the raw message strings", async () => {
    const raw = ['  "Quoted and short"  ', "[Name], happy birthday!"];
    reply(candidate(JSON.stringify({ suggestions: raw })));
    expect(await generate()).toEqual({ ok: true, value: raw });
  });

  it.each([
    ["SAFETY", "blocked"],
    ["PROHIBITED_CONTENT", "blocked"],
    ["BLOCKLIST", "blocked"],
    ["RECITATION", "blocked"],
    ["SPII", "blocked"],
    ["MAX_TOKENS", "truncated"],
  ])("maps finish reason %s to %s", async (finishReason, kind) => {
    reply(candidate('{"suggestions":["Happy', finishReason));
    expect(await generate()).toEqual({ ok: false, error: { kind } });
  });

  it("maps a blocked prompt to blocked", async () => {
    reply({ promptFeedback: { blockReason: "SAFETY" } });
    expect(await generate()).toEqual({ ok: false, error: { kind: "blocked" } });
  });

  it.each([
    ["no candidates", {}],
    ["no text", { candidates: [{ finishReason: "STOP" }] }],
    ["text that is not JSON", candidate("Happy birthday!")],
    ["JSON outside the schema", candidate('{"messages":["a","b"]}')],
    ["a single message", candidate('{"suggestions":["Happy birthday."]}')],
    ["non-string messages", candidate('{"suggestions":[1,2]}')],
    ["JSON null", candidate("null")],
  ])("maps %s to invalid_output", async (_name, body) => {
    reply(body);
    expect(await generate()).toEqual({ ok: false, error: { kind: "invalid_output" } });
  });
});

describe("createGeminiLlmProvider: failures", () => {
  it("maps HTTP 429 to rate_limited with a single request", async () => {
    reply(apiError(429), 429);
    expect(await generate()).toEqual({ ok: false, error: { kind: "rate_limited" } });
    expect(requests).toHaveLength(1);
  });

  it("reads the retry delay of a 429 from RetryInfo", async () => {
    reply(
      apiError(429, [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "0.5s" }]),
      429,
    );
    expect(await generate()).toEqual({
      ok: false,
      error: { kind: "rate_limited", retryAfterMs: 500 },
    });
  });

  it.each([500, 503, 504])("maps HTTP %i to unavailable with a single request", async (status) => {
    reply(apiError(status), status);
    expect(await generate()).toEqual({ ok: false, error: { kind: "unavailable", status } });
    expect(requests).toHaveLength(1);
  });

  it.each([400, 401, 403, 404])("maps HTTP %i to config", async (status) => {
    reply(apiError(status), status);
    expect(await generate()).toEqual({ ok: false, error: { kind: "config", status } });
  });

  it("maps HTTP 408 to timeout, not config", async () => {
    reply(apiError(408), 408);
    expect(await generate()).toEqual({ ok: false, error: { kind: "timeout" } });
  });

  it("maps HTTP 499 (cancelled upstream) to unavailable, not config", async () => {
    reply(apiError(499), 499);
    expect(await generate()).toEqual({ ok: false, error: { kind: "unavailable", status: 499 } });
  });

  it("maps a network error to unavailable with a single request", async () => {
    server.use(http.post(API, () => HttpResponse.error()));
    expect(await generate()).toEqual({ ok: false, error: { kind: "unavailable" } });
    expect(requests).toHaveLength(1);
  });

  it("maps an abort to timeout and cancels the request", async () => {
    let cancelled: AbortSignal | undefined;
    server.use(
      http.post(API, async ({ request }) => {
        cancelled = request.signal;
        await delay("infinite");
        return HttpResponse.json({});
      }),
    );
    expect(await generate(AbortSignal.timeout(100))).toEqual({
      ok: false,
      error: { kind: "timeout" },
    });
    expect(cancelled?.aborted).toBe(true);
  });

  it("does not call the API when the signal is already aborted", async () => {
    expect(await generate(AbortSignal.abort())).toEqual({
      ok: false,
      error: { kind: "timeout" },
    });
    expect(requests).toHaveLength(0);
  });

  it.each([undefined, "", "   "])("maps API key %o to config without any request", async (key) => {
    const llm = createGeminiLlmProvider({ apiKey: key, model: MODEL });
    expect(await llm.generate(input, { signal: new AbortController().signal })).toEqual({
      ok: false,
      error: { kind: "config" },
    });
    expect(requests).toHaveLength(0);
  });

  it("never writes the API key to the console or into the failure", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
      vi.spyOn(console, method),
    );
    reply({ error: { code: 403, message: `bad key ${KEY}` } }, 403);
    const result = await generate();
    expect(JSON.stringify(result)).not.toContain(KEY);
    expect(JSON.stringify(spies.map((spy) => spy.mock.calls))).not.toContain(KEY);
  });
});
