// @vitest-environment node
import { ErrorResponseSchema } from "@gift/contracts";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// "server-only" throws outside a React Server environment; tests run the module directly.
vi.mock("server-only", () => ({}));

const { POST } = await import("./route");

const BACKEND_URL = "http://backend.test:4000";
const ENDPOINT = `${BACKEND_URL}/suggestions`;
const REQUEST_ID = "3f0c8a52-6c0e-4a4b-9d2f-0a6c2f0f6b11";
const BODY = JSON.stringify({ occasion: "Birthday", relationship: "Friend", regenerate: false });

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
  vi.stubEnv("API_BASE_URL", BACKEND_URL);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  server.resetHandlers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
afterAll(() => server.close());

function incoming(headers: Record<string, string> = {}, body = BODY): Request {
  return new Request("http://web.test/api/suggestions", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
  });
}

/** Records what reaches the backend and answers with a minimal 200. */
function captureBackendRequest() {
  const seen: { headers?: Headers; body?: string } = {};
  server.use(
    http.post(ENDPOINT, async ({ request }) => {
      seen.headers = request.headers;
      seen.body = await request.text();
      return HttpResponse.json({ ok: true });
    }),
  );
  return seen;
}

describe("POST /api/suggestions", () => {
  it("forwards the body unchanged", async () => {
    const seen = captureBackendRequest();
    const raw = '{ "occasion": "  Birthday ", "relationship": "Friend", "extra": 1 }';

    await POST(incoming({}, raw));

    expect(seen.body).toBe(raw);
    expect(seen.headers?.get("content-type")).toBe("application/json");
  });

  it.each([
    [200, '{"suggestions":["a","b"],"source":"llm","requestId":"x"}'],
    [400, '{"error":{"code":"INVALID_INPUT","message":"m","fields":["occasion"]},"requestId":"x"}'],
    [429, '{"error":{"code":"RATE_LIMITED","message":"m"},"requestId":"x"}'],
    [500, '{"error":{"code":"INTERNAL_ERROR","message":"Something went wrong"},"requestId":"x"}'],
  ])("passes a %i status and body through unchanged", async (status, body) => {
    server.use(
      http.post(
        ENDPOINT,
        () =>
          new HttpResponse(body, {
            status,
            headers: { "content-type": "application/json; charset=utf-8" },
          }),
      ),
    );

    const response = await POST(incoming());

    expect(response.status).toBe(status);
    expect(await response.text()).toBe(body);
    expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8");
  });

  it("passes the useful headers through and drops the rest", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        HttpResponse.json(
          {},
          {
            status: 429,
            headers: {
              "retry-after": "42",
              "x-request-id": REQUEST_ID,
              "x-cache": "MISS",
              "x-powered-by": "Express",
            },
          },
        ),
      ),
    );

    const response = await POST(incoming());

    expect(response.headers.get("retry-after")).toBe("42");
    expect(response.headers.get("x-request-id")).toBe(REQUEST_ID);
    expect(response.headers.get("x-cache")).toBe("MISS");
    expect(response.headers.has("x-powered-by")).toBe(false);
  });

  async function expectUnavailable(response: Response) {
    expect(response.status).toBe(503);
    const body = ErrorResponseSchema.parse(await response.json());
    expect(body.error.code).toBe("UPSTREAM_UNAVAILABLE");
    expect(body.error.message).not.toMatch(/fetch|ECONN|backend|timeout|http/i);
    expect(response.headers.get("x-request-id")).toBe(body.requestId);
  }

  const loggedCause = () =>
    JSON.parse(String(vi.mocked(console.error).mock.calls.at(-1)?.[0])).cause as string;

  it("answers 503 UPSTREAM_UNAVAILABLE when the backend is unreachable", async () => {
    server.use(http.post(ENDPOINT, () => HttpResponse.error()));

    await expectUnavailable(await POST(incoming()));
    expect(loggedCause()).toBe("network");
  });

  it("answers in the contract shape when the request body cannot be read", async () => {
    const seen = captureBackendRequest();
    const broken = new Request("http://web.test/api/suggestions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: new ReadableStream({ start: (controller) => controller.error(new Error("aborted")) }),
      duplex: "half",
    } as RequestInit);

    await expectUnavailable(await POST(broken));
    expect(loggedCause()).toBe("request_body");
    expect(seen.body).toBeUndefined();
  });

  it("logs a bad API_BASE_URL as a configuration error, not an outage", async () => {
    vi.stubEnv("API_BASE_URL", "backend:4000");

    await expectUnavailable(await POST(incoming()));
    expect(loggedCause()).toBe("config");
  });

  it("answers 503 when the backend takes longer than 9 seconds", async () => {
    vi.useFakeTimers();
    server.use(http.post(ENDPOINT, () => new Promise<never>(() => {})));

    let settled = false;
    const pending = POST(incoming()).finally(() => (settled = true));
    await vi.advanceTimersByTimeAsync(8999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    await expectUnavailable(await pending);
    expect(loggedCause()).toBe("timeout");
  });

  it.each([
    ["a single address", "203.0.113.7", "203.0.113.7"],
    ["the closest hop of a chain", "198.51.100.1, 203.0.113.7", "203.0.113.7"],
    ["an IPv6 address", "2001:db8::1", "2001:db8::1"],
  ])("forwards the client IP: %s", async (_name, header, expected) => {
    const seen = captureBackendRequest();

    await POST(incoming({ "x-forwarded-for": header }));

    expect(seen.headers?.get("x-forwarded-for")).toBe(expected);
  });

  it.each([[{}], [{ "x-forwarded-for": "not-an-ip" }]] as Record<string, string>[][])(
    "sends no X-Forwarded-For without a valid address (%o)",
    async (headers) => {
      const seen = captureBackendRequest();

      await POST(incoming(headers));

      expect(seen.headers?.has("x-forwarded-for")).toBe(false);
    },
  );
});
