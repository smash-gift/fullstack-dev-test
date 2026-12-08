import { ErrorResponseSchema } from "@gift/contracts";
import type { Store } from "express-rate-limit";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { silentLogger } from "../../../../test/helpers/silent-logger.js";
import type { GenerateSuggestions } from "../../../application/generate-suggestions.js";
import { createApp, type AppDeps } from "./create-app.js";

const VALID_BODY = { occasion: "Birthday", relationship: "Friend" };

function build(rateLimit: AppDeps["rateLimit"] = { limitPerMinute: 10 }) {
  const generateSuggestions = vi.fn<GenerateSuggestions>(async () => ({
    result: { source: "llm", suggestions: ["Happy birthday to you!", "Have a wonderful day."] },
    cache: "MISS",
  }));
  const logger = silentLogger();
  const app = createApp({
    logger,
    checkRedis: async () => true,
    generateSuggestions,
    rateLimit,
  });
  const post = (forwardedFor = "203.0.113.1") =>
    request(app).post("/suggestions").set("X-Forwarded-For", forwardedFor).send(VALID_BODY);
  return { app, post, generateSuggestions, logger };
}

async function exhaust(post: () => PromiseLike<{ status: number }>, times = 10) {
  for (let i = 0; i < times; i += 1) {
    expect((await post()).status).toBe(200);
  }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("rate limit on POST /suggestions", () => {
  it("rejects the 11th call with 429 and Retry-After without calling the use case", async () => {
    const { post, generateSuggestions } = build();
    await exhaust(post);
    const res = await post();

    expect(res.status).toBe(429);
    expect(ErrorResponseSchema.parse(res.body)).toEqual({
      error: { code: "RATE_LIMITED", message: expect.any(String) },
      requestId: res.headers["x-request-id"],
    });
    expect(Number(res.headers["retry-after"])).toBeGreaterThan(0);
    expect(Number(res.headers["retry-after"])).toBeLessThanOrEqual(60);
    expect(res.headers["x-cache"]).toBeUndefined();
    expect(generateSuggestions).toHaveBeenCalledTimes(10);
  });

  it("sends the standard RateLimit-* headers and no legacy ones", async () => {
    const { post } = build();
    const res = await post();

    expect(res.headers["ratelimit-limit"]).toBe("10");
    expect(res.headers["ratelimit-remaining"]).toBe("9");
    expect(res.headers["ratelimit-reset"]).toBeDefined();
    expect(res.headers["ratelimit-policy"]).toBe("10;w=60");
    expect(res.headers["x-ratelimit-limit"]).toBeUndefined();
  });

  it("counts invalid and malformed requests too", async () => {
    const { app, post } = build({ limitPerMinute: 2 });
    const invalid = () => request(app).post("/suggestions").set("X-Forwarded-For", "203.0.113.1");
    expect((await invalid().send({})).status).toBe(400);
    expect((await invalid().type("json").send("{")).status).toBe(400);

    expect((await post()).status).toBe(429);
  });

  it("limits each client IP separately, using X-Forwarded-For from the private network", async () => {
    const { post } = build({ limitPerMinute: 1 });
    expect((await post("203.0.113.1")).status).toBe(200);
    expect((await post("203.0.113.2")).status).toBe(200);
    expect((await post("203.0.113.1")).status).toBe(429);
  });

  it("ignores addresses a public client prepends to X-Forwarded-For", async () => {
    const { post } = build({ limitPerMinute: 1 });
    expect((await post("198.51.100.1, 203.0.113.1")).status).toBe(200);
    expect((await post("198.51.100.2, 203.0.113.1")).status).toBe(429);
  });

  it("does not limit GET /health", async () => {
    const { app } = build({ limitPerMinute: 1 });
    await request(app).get("/health");
    const res = await request(app).get("/health");

    expect(res.status).toBe(200);
    expect(res.headers["ratelimit-limit"]).toBeUndefined();
  });

  it("raises no library validation complaints", async () => {
    const warn = vi.spyOn(console, "warn");
    const error = vi.spyOn(console, "error");
    const { post, logger } = build({ limitPerMinute: 1 });
    await post();
    await post();

    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(logger.records).toEqual([]);
  });

  it("lets the request pass and logs a warning when the store fails", async () => {
    const consoleError = vi.spyOn(console, "error");
    const failure = new Error("redis is down");
    const store: Store = {
      increment: async () => {
        throw failure;
      },
      decrement: async () => {},
      resetKey: async () => {},
    };
    const { post, generateSuggestions, logger } = build({ limitPerMinute: 1, store });

    expect((await post()).status).toBe(200);
    expect((await post()).status).toBe(200);
    expect(generateSuggestions).toHaveBeenCalledTimes(2);
    expect(logger.records).toContainEqual({
      level: "warn",
      entry: expect.objectContaining({ err: failure }),
    });
    expect(logger.records.every((record) => record.level === "warn")).toBe(true);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("logs a warning when the store fails to initialize", async () => {
    const failure = new Error("not connected yet");
    const store: Store = {
      init: async () => {
        throw failure;
      },
      increment: async () => ({ totalHits: 1, resetTime: new Date(Date.now() + 60_000) }),
      decrement: async () => {},
      resetKey: async () => {},
    };
    const { post, logger } = build({ limitPerMinute: 10, store });

    expect((await post()).status).toBe(200);
    expect(logger.records).toContainEqual({
      level: "warn",
      entry: expect.objectContaining({ err: failure }),
    });
  });
});
