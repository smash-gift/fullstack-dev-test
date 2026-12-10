import { describe, expect, it } from "vitest";

import { fakeLlm, textResult, threeSuggestions } from "./test/fake-llm.js";
import { authHeaders, buildTestApp } from "./test/test-app.js";

describe("GET /health", () => {
  it("responds with status ok", async () => {
    const app = buildTestApp({ llm: fakeLlm(() => textResult({})).llm });

    const response = await app.inject({ method: "GET", url: "/health" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
  });
});

describe("POST /v1/suggestions", () => {
  it("returns three LLM suggestions for Birthday + Friend", async () => {
    const { llm, calls } = fakeLlm(() => textResult({ suggestions: threeSuggestions }));
    const app = buildTestApp({ llm });

    const response = await app.inject({
      method: "POST",
      url: "/v1/suggestions",
      headers: authHeaders,
      payload: { occasion: "Birthday", relationship: "Friend" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ suggestions: threeSuggestions, source: "llm" });
    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0]!.input)).toEqual({ occasion: "Birthday", relationship: "Friend" });
  });

  it("trims the inputs before sending them to the model", async () => {
    const { llm, calls } = fakeLlm(() => textResult({ suggestions: threeSuggestions }));
    const app = buildTestApp({ llm });

    await app.inject({
      method: "POST",
      url: "/v1/suggestions",
      headers: authHeaders,
      payload: { occasion: "  Birthday ", relationship: " Friend  " },
    });

    expect(JSON.parse(calls[0]!.input)).toEqual({ occasion: "Birthday", relationship: "Friend" });
  });
});
