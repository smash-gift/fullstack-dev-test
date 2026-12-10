import { describe, expect, it } from "vitest";

import { fakeLlm, textResult, threeSuggestions } from "./test/fake-llm.js";
import { authHeaders, buildTestApp, TEST_API_KEY } from "./test/test-app.js";

const payload = { occasion: "Birthday", relationship: "Friend" };

function appWith(rateLimitPolicy?: { max: number; timeWindowMs: number }) {
  const fake = fakeLlm(() => textResult({ suggestions: threeSuggestions }));
  return {
    app: buildTestApp({ llm: fake.llm, ...(rateLimitPolicy && { rateLimitPolicy }) }),
    calls: fake.calls,
  };
}

async function send(app: ReturnType<typeof buildTestApp>, headers: Record<string, string>) {
  return app.inject({ method: "POST", url: "/v1/suggestions", headers, payload });
}

describe("API key", () => {
  it.each([
    ["without the header", {}],
    ["with a wrong key", { "x-api-key": "wrong-key-0123456789" }],
    ["with a key that only shares a prefix", { "x-api-key": TEST_API_KEY.slice(0, -1) }],
  ])("rejects a request %s with 401 and never calls the LLM", async (_, headers) => {
    const { app, calls } = appWith();

    const response = await app.inject({ method: "POST", url: "/v1/suggestions", headers, payload });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      error: { code: "UNAUTHORIZED", message: "Missing or invalid API key." },
    });
    expect(calls).toHaveLength(0);
  });

  it("accepts the shared secret", async () => {
    const { app } = appWith();

    const response = await app.inject({
      method: "POST",
      url: "/v1/suggestions",
      headers: authHeaders,
      payload,
    });

    expect(response.statusCode).toBe(200);
  });

  it("keeps /health public and outside the rate limit", async () => {
    const { app } = appWith({ max: 1, timeWindowMs: 60_000 });

    const statuses = [];
    for (let i = 0; i < 3; i++) {
      // oxlint-disable-next-line no-await-in-loop -- sequential on purpose
      statuses.push((await app.inject({ method: "GET", url: "/health" })).statusCode);
    }

    expect(statuses).toEqual([200, 200, 200]);
  });
});

describe("rate limit", () => {
  it("answers 429 with Retry-After once a client exceeds the limit", async () => {
    const { app, calls } = appWith({ max: 2, timeWindowMs: 60_000 });

    await send(app, authHeaders);
    await send(app, authHeaders);
    const limited = await send(app, authHeaders);

    expect(limited.statusCode).toBe(429);
    expect(limited.headers["retry-after"]).toBe("60");
    expect(limited.json()).toEqual({
      error: {
        code: "RATE_LIMITED",
        message: "Too many requests. Please try again in 60 seconds.",
      },
    });
    // The second request is served from the cache; the third never reaches the service.
    expect(calls).toHaveLength(1);
  });

  it("counts each forwarded client IP separately when the request carries the secret", async () => {
    const { app } = appWith({ max: 1, timeWindowMs: 60_000 });

    const first = await send(app, { ...authHeaders, "x-forwarded-for": "203.0.113.1" });
    const other = await send(app, { ...authHeaders, "x-forwarded-for": "203.0.113.2, 10.0.0.1" });
    const firstAgain = await send(app, { ...authHeaders, "x-forwarded-for": "203.0.113.1" });

    expect([first.statusCode, other.statusCode, firstAgain.statusCode]).toEqual([200, 200, 429]);
  });

  it("rejects a spoofed x-forwarded-for without the secret before it reaches the limiter", async () => {
    const { app, calls } = appWith({ max: 1, timeWindowMs: 60_000 });

    const response = await send(app, {
      "x-api-key": "wrong-key-0123456789",
      "x-forwarded-for": "198.51.100.1",
    });

    expect(response.statusCode).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it("counts requests without x-forwarded-for against the caller's own address", async () => {
    const { app } = appWith({ max: 1, timeWindowMs: 60_000 });

    await send(app, authHeaders);
    const second = await send(app, authHeaders);

    expect(second.statusCode).toBe(429);
  });
});
