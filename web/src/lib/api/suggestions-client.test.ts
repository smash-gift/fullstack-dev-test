import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { requestSuggestions } from "./suggestions-client";

const request = { occasion: "Birthday", relationship: "Friend", regenerate: false };
const requestId = "3f0c8a52-6c0e-4a4b-9d2f-0a6c2f0f6b11";
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  server.resetHandlers();
  vi.useRealTimers();
});
afterAll(() => server.close());

function respond(response: () => Response) {
  server.use(http.post("*/api/suggestions", response));
}

describe("requestSuggestions", () => {
  it("returns a response that matches the contract", async () => {
    const body = { suggestions: ["One message.", "Two message."], source: "llm", requestId };
    respond(() => HttpResponse.json(body));

    await expect(requestSuggestions(request)).resolves.toEqual({ kind: "success", response: body });
  });

  it("treats an off-contract 200 as an internal error", async () => {
    respond(() => HttpResponse.json({ suggestions: [] }));

    await expect(requestSuggestions(request)).resolves.toEqual({
      kind: "error",
      error: { code: "INTERNAL_ERROR" },
    });
  });

  it("keeps the invalid fields of a 400", async () => {
    respond(() =>
      HttpResponse.json(
        { error: { code: "INVALID_INPUT", message: "m", fields: ["occasion"] }, requestId },
        { status: 400 },
      ),
    );

    await expect(requestSuggestions(request)).resolves.toEqual({
      kind: "error",
      error: { code: "INVALID_INPUT", fields: ["occasion"] },
    });
  });

  it("reads Retry-After on a 429", async () => {
    respond(() =>
      HttpResponse.json(
        { error: { code: "RATE_LIMITED", message: "m" }, requestId },
        { status: 429, headers: { "retry-after": "17" } },
      ),
    );

    await expect(requestSuggestions(request)).resolves.toEqual({
      kind: "error",
      error: { code: "RATE_LIMITED", retryAfterSeconds: 17 },
    });
  });

  it("copes with a non-JSON error page", async () => {
    respond(() => new HttpResponse("<html>Bad gateway</html>", { status: 502 }));

    await expect(requestSuggestions(request)).resolves.toEqual({
      kind: "error",
      error: { code: "INTERNAL_ERROR" },
    });
  });

  it("reports a network failure", async () => {
    respond(() => HttpResponse.error());

    await expect(requestSuggestions(request)).resolves.toEqual({
      kind: "error",
      error: { code: "NETWORK" },
    });
  });

  it("times out after 10 seconds", async () => {
    vi.useFakeTimers();
    server.use(http.post("*/api/suggestions", () => new Promise<never>(() => {})));

    const pending = requestSuggestions(request);
    await vi.advanceTimersByTimeAsync(10_000);

    await expect(pending).resolves.toEqual({ kind: "error", error: { code: "TIMEOUT" } });
  });

  it("reports an abort by the caller as aborted, not as an error", async () => {
    server.use(http.post("*/api/suggestions", () => new Promise<never>(() => {})));
    const controller = new AbortController();

    const pending = requestSuggestions(request, { signal: controller.signal });
    controller.abort();

    await expect(pending).resolves.toEqual({ kind: "aborted" });
  });
});
