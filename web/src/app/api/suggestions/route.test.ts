// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "./route";

const suggestions = ["One.", "Two.", "Three."].map((text, index) => ({ id: `id${index}`, text }));
const SECRET = "shared-secret-0123456789";

function clientRequest(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://localhost:3000/api/suggestions", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function backendReplies(response: Response | Error) {
  const fetchMock = vi.fn<typeof fetch>();
  if (response instanceof Error) fetchMock.mockRejectedValue(response);
  else fetchMock.mockResolvedValue(response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  vi.stubEnv("BACKEND_URL", "http://backend.test:4000/");
  vi.stubEnv("INTERNAL_API_KEY", SECRET);
  vi.stubEnv("TRUST_PROXY_HEADERS", "false");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/suggestions (proxy)", () => {
  it("forwards the request to the backend and returns its suggestions", async () => {
    const fetchMock = backendReplies(Response.json({ suggestions, source: "llm" }));

    const response = await POST(clientRequest({ occasion: "Birthday", relationship: "Friend" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ suggestions, source: "llm" });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://backend.test:4000/v1/suggestions",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ occasion: "Birthday", relationship: "Friend" }),
      }),
    );
  });

  it("sends the shared secret to the backend", async () => {
    const fetchMock = backendReplies(Response.json({ suggestions, source: "llm" }));

    await POST(clientRequest({}));

    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(headers.get("x-api-key")).toBe(SECRET);
  });

  it("does not forward a client-supplied x-forwarded-for by default", async () => {
    const fetchMock = backendReplies(Response.json({ suggestions, source: "llm" }));

    await POST(clientRequest({}, { "x-forwarded-for": "6.6.6.6" }));

    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(headers.has("x-forwarded-for")).toBe(false);
  });

  it("forwards the address the edge proxy saw (last x-forwarded-for entry) when trusted", async () => {
    vi.stubEnv("TRUST_PROXY_HEADERS", "true");
    const fetchMock = backendReplies(Response.json({ suggestions, source: "llm" }));

    // "6.6.6.6" was forged by the client; the edge proxy appended the real address.
    await POST(clientRequest({}, { "x-forwarded-for": "6.6.6.6, 203.0.113.9" }));

    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(headers.get("x-forwarded-for")).toBe("203.0.113.9");
  });

  it("rejects a non-JSON content type with 415 without calling the backend", async () => {
    const fetchMock = backendReplies(Response.json({ suggestions, source: "llm" }));

    const response = await POST(
      new Request("http://localhost:3000/api/suggestions", {
        method: "POST",
        headers: { "content-type": "text/plain" },
        body: JSON.stringify({ occasion: "Birthday", relationship: "Friend" }),
      }),
    );

    expect(response.status).toBe(415);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forwards a body with the most seen ids the backend accepts", async () => {
    const fetchMock = backendReplies(Response.json({ suggestions, source: "bank" }));
    const seen = Array.from({ length: 100 }, () => "Ab3dEf7hJ9");

    const response = await POST(
      clientRequest({ occasion: "Birthday", relationship: "Friend", seen }),
    );

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("rejects a body over 4 KB with 413 without calling the backend", async () => {
    const fetchMock = backendReplies(Response.json({ suggestions, source: "llm" }));

    const response = await POST(clientRequest({ occasion: "x".repeat(5000) }));

    expect(response.status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("passes a 429 through with Retry-After", async () => {
    const envelope = {
      error: {
        code: "RATE_LIMITED",
        message: "Too many requests. Please try again in 42 seconds.",
      },
    };
    backendReplies(Response.json(envelope, { status: 429, headers: { "retry-after": "42" } }));

    const response = await POST(clientRequest({}));

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("42");
    expect(await response.json()).toEqual(envelope);
  });

  it("hides a backend 401 (secret mismatch) behind a generic 502", async () => {
    backendReplies(
      Response.json(
        { error: { code: "UNAUTHORIZED", message: "Missing or invalid API key." } },
        { status: 401 },
      ),
    );

    const response = await POST(clientRequest({}));
    const text = await response.text();

    expect(response.status).toBe(502);
    expect(text).not.toContain("API key");
  });

  it("drops fields outside the contract", async () => {
    backendReplies(Response.json({ suggestions, source: "llm", debug: "internal" }));

    const response = await POST(clientRequest({}));

    expect(await response.json()).toEqual({ suggestions, source: "llm" });
  });

  it("passes a backend 400 envelope through", async () => {
    const envelope = { error: { code: "INVALID_INPUT", message: "Occasion is required." } };
    backendReplies(Response.json(envelope, { status: 400 }));

    const response = await POST(clientRequest({}));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(envelope);
  });

  it("answers 503 when the backend is unreachable, without details", async () => {
    backendReplies(new TypeError("connect ECONNREFUSED 10.0.0.7:4000"));

    const response = await POST(clientRequest({}));
    const text = await response.text();

    expect(response.status).toBe(503);
    expect(JSON.parse(text)).toMatchObject({ error: { code: "SERVICE_UNAVAILABLE" } });
    expect(text).not.toContain("ECONNREFUSED");
  });

  it.each([
    [
      "a backend 500",
      Response.json({ error: { code: "X", message: "stack at db.ts:42" } }, { status: 500 }),
    ],
    ["a non-JSON body", new Response("<html>proxy error</html>", { status: 200 })],
    ["a body outside the contract", Response.json({ result: "?" })],
  ])("answers 502 with a generic message for %s", async (_, backendResponse) => {
    backendReplies(backendResponse);

    const response = await POST(clientRequest({}));
    const text = await response.text();

    expect(response.status).toBe(502);
    expect(JSON.parse(text)).toEqual({
      error: { code: "INTERNAL_ERROR", message: "Something went wrong. Please try again." },
    });
    expect(text).not.toContain("db.ts");
  });
});
