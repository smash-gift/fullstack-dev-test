import { ErrorResponseSchema } from "@gift/contracts";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import type { GenerateSuggestions } from "../../../application/generate-suggestions.js";
import type { Logger } from "../../../application/ports/logger.js";
import { createApp, type AppDeps } from "./create-app.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fakeLogger(): Logger {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
}

function build(overrides: Partial<AppDeps> = {}) {
  const deps: AppDeps = {
    logger: fakeLogger(),
    checkRedis: async () => true,
    generateSuggestions: vi.fn<GenerateSuggestions>(),
    rateLimit: { limitPerMinute: 10 },
    ...overrides,
  };
  return { app: createApp(deps), deps };
}

describe("GET /health", () => {
  it("returns 200 when Redis answers PING", async () => {
    const { app } = build();
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("returns 503 when Redis does not answer", async () => {
    const { app } = build({ checkRedis: async () => false });
    const res = await request(app).get("/health");
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: "unavailable" });
  });

  it("returns 503 when the Redis check throws", async () => {
    const { app } = build({
      checkRedis: async () => {
        throw new Error("connection refused");
      },
    });
    const res = await request(app).get("/health");
    expect(res.status).toBe(503);
    expect(JSON.stringify(res.body)).not.toContain("connection refused");
  });
});

describe("request id", () => {
  it("sets a generated UUID in X-Request-Id on every response", async () => {
    const { app } = build();
    const res = await request(app).get("/health");
    expect(res.headers["x-request-id"]).toMatch(UUID_RE);
  });

  it("reuses a valid incoming X-Request-Id", async () => {
    const { app } = build();
    const id = "3b241101-e2bb-4255-8caf-4136c566a962";
    const res = await request(app).get("/health").set("X-Request-Id", id);
    expect(res.headers["x-request-id"]).toBe(id);
  });

  it("replaces an invalid incoming X-Request-Id", async () => {
    const { app } = build();
    const res = await request(app).get("/health").set("X-Request-Id", "<script>");
    expect(res.headers["x-request-id"]).toMatch(UUID_RE);
  });

  it("sets X-Request-Id on unknown routes too, with a contract-shaped error body", async () => {
    const { app } = build();
    const res = await request(app).get("/nope");
    expect(res.status).toBe(404);
    expect(res.headers["x-request-id"]).toMatch(UUID_RE);
    const body = ErrorResponseSchema.parse(res.body);
    expect(body.error).toEqual({ code: "NOT_FOUND", message: "Not found" });
    expect(body.requestId).toBe(res.headers["x-request-id"]);
  });
});

describe("unexpected errors", () => {
  it("map to a generic 500 without technical detail", async () => {
    const { app, deps } = build({
      extraRoutes: (router) => {
        router.get("/boom", () => {
          throw new Error("secret stack detail");
        });
      },
    });
    const res = await request(app).get("/boom");
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: { code: "INTERNAL_ERROR", message: "Something went wrong" },
      requestId: res.headers["x-request-id"],
    });
    expect(JSON.stringify(res.body)).not.toContain("secret stack detail");
    expect(deps.logger.error).toHaveBeenCalledOnce();
  });
});
