import { ErrorResponseSchema, SuggestionResponseSchema } from "@gift/contracts";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { silentLogger } from "../../../../test/helpers/silent-logger.js";
import type {
  GenerateSuggestions,
  GenerateSuggestionsOutput,
} from "../../../application/generate-suggestions.js";
import { createApp } from "./create-app.js";

const LLM_OUTPUT: GenerateSuggestionsOutput = {
  result: { source: "llm", suggestions: ["Happy birthday to you!", "Have a wonderful day."] },
  cache: "MISS",
};

const VALID_BODY = { occasion: "Birthday", relationship: "Friend" };

function build(output: GenerateSuggestionsOutput = LLM_OUTPUT) {
  const generateSuggestions = vi.fn<GenerateSuggestions>(async () => output);
  const logger = silentLogger();
  const app = createApp({
    logger,
    checkRedis: async () => true,
    generateSuggestions,
    rateLimit: { limitPerMinute: 100 },
  });
  return { app, generateSuggestions, logger };
}

describe("POST /suggestions", () => {
  it("returns 200 with the contract body, X-Cache and X-Request-Id", async () => {
    const { app } = build();
    const res = await request(app).post("/suggestions").send(VALID_BODY);

    expect(res.status).toBe(200);
    expect(res.headers["x-cache"]).toBe("MISS");
    expect(res.body).toEqual({
      suggestions: LLM_OUTPUT.result.suggestions,
      source: "llm",
      requestId: res.headers["x-request-id"],
    });
    expect(SuggestionResponseSchema.safeParse(res.body).success).toBe(true);
  });

  it("passes the normalized input and the request id to the use case", async () => {
    const { app, generateSuggestions } = build();
    const res = await request(app)
      .post("/suggestions")
      .send({ occasion: "  Mother’s   Day ", relationship: "Parent" });

    expect(generateSuggestions).toHaveBeenCalledExactlyOnceWith({
      occasion: "Mother's Day",
      relationship: "Parent",
      regenerate: false,
      requestId: res.headers["x-request-id"],
    });
  });

  it("forwards regenerate", async () => {
    const { app, generateSuggestions } = build();
    await request(app)
      .post("/suggestions")
      .send({ ...VALID_BODY, regenerate: true });

    expect(generateSuggestions.mock.calls[0]?.[0].regenerate).toBe(true);
  });

  it("includes the category on fallback and reports a pool HIT in X-Cache", async () => {
    const { app } = build({
      result: { source: "fallback", suggestions: ["One message.", "Two."], category: "birthday" },
      cache: "HIT",
    });
    const res = await request(app).post("/suggestions").send(VALID_BODY);

    expect(res.status).toBe(200);
    expect(res.headers["x-cache"]).toBe("HIT");
    expect(res.body).toEqual({
      suggestions: ["One message.", "Two."],
      source: "fallback",
      category: "birthday",
      requestId: res.headers["x-request-id"],
    });
  });

  it.each([
    ["a missing field", { occasion: "Birthday" }, ["relationship"]],
    ["both fields missing", {}, ["occasion", "relationship"]],
    ["forbidden characters", { ...VALID_BODY, occasion: "<script>" }, ["occasion"]],
    ["a too short field", { ...VALID_BODY, relationship: "a" }, ["relationship"]],
    ["a field with two problems", { ...VALID_BODY, occasion: "!" }, ["occasion"]],
    ["a non-boolean regenerate", { ...VALID_BODY, regenerate: "yes" }, ["regenerate"]],
  ])("returns 400 INVALID_INPUT for %s", async (_name, body, fields) => {
    const { app, generateSuggestions } = build();
    const res = await request(app).post("/suggestions").send(body);

    expect(res.status).toBe(400);
    expect(ErrorResponseSchema.parse(res.body)).toEqual({
      error: { code: "INVALID_INPUT", message: expect.any(String), fields },
      requestId: res.headers["x-request-id"],
    });
    expect(generateSuggestions).not.toHaveBeenCalled();
  });

  it.each([
    ["malformed JSON", "application/json", '{"occasion":'],
    ["a JSON array", "application/json", "[]"],
    ["a JSON primitive", "application/json", '"Birthday"'],
    ["a non-JSON content type", "text/plain", "Birthday"],
    ["an oversized body", "application/json", JSON.stringify({ occasion: "a".repeat(20_000) })],
    ["an unsupported charset", "application/json; charset=latin9", "{}"],
  ])("returns 400 INVALID_INPUT without fields for %s", async (_name, type, payload) => {
    const { app, generateSuggestions, logger } = build();
    const res = await request(app).post("/suggestions").set("Content-Type", type).send(payload);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: { code: "INVALID_INPUT", message: "Invalid request body" },
      requestId: res.headers["x-request-id"],
    });
    expect(generateSuggestions).not.toHaveBeenCalled();
    expect(logger.records.filter((record) => record.level === "error")).toEqual([]);
  });

  it("maps an unexpected exception to a generic 500 without technical detail", async () => {
    const { app, generateSuggestions, logger } = build();
    generateSuggestions.mockRejectedValueOnce(new Error("gemini api key leaked in message"));
    const res = await request(app).post("/suggestions").send(VALID_BODY);

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: { code: "INTERNAL_ERROR", message: "Something went wrong" },
      requestId: res.headers["x-request-id"],
    });
    expect(res.text).not.toContain("gemini");
    expect(res.headers["x-cache"]).toBeUndefined();
    expect(logger.records).toContainEqual({
      level: "error",
      entry: expect.objectContaining({ requestId: res.headers["x-request-id"] }),
    });
  });
});
