import { describe, expect, it } from "vitest";

import { fakeLlm, textResult, threeSuggestions } from "./test/fake-llm.js";
import { authHeaders, buildTestApp } from "./test/test-app.js";

function appWithLlm() {
  const fake = fakeLlm(() => textResult({ suggestions: threeSuggestions }));
  return { app: buildTestApp({ llm: fake.llm }), calls: fake.calls };
}

function post(payload: object) {
  const { app, calls } = appWithLlm();
  return app
    .inject({ method: "POST", url: "/v1/suggestions", headers: authHeaders, payload })
    .then((response) => ({ response, calls }));
}

describe("POST /v1/suggestions input validation", () => {
  it.each([
    ["missing occasion", { relationship: "Friend" }, "Occasion is required."],
    ["missing relationship", { occasion: "Birthday" }, "Relationship is required."],
    ["a non-string occasion", { occasion: 42, relationship: "Friend" }, "Occasion is required."],
    [
      "a 1-character occasion",
      { occasion: "B", relationship: "Friend" },
      "Occasion must be at least 2 characters.",
    ],
    [
      "a blank occasion",
      { occasion: "   ", relationship: "Friend" },
      "Occasion must be at least 2 characters.",
    ],
    [
      "a 41-character relationship",
      { occasion: "Birthday", relationship: "a".repeat(41) },
      "Relationship must be at most 40 characters.",
    ],
    [
      "markup",
      { occasion: "<script>", relationship: "Friend" },
      "Occasion can only contain letters, spaces and basic punctuation.",
    ],
    [
      "braces",
      { occasion: "Birthday", relationship: "{ignore rules}" },
      "Relationship can only contain letters, spaces and basic punctuation.",
    ],
    [
      "digits",
      { occasion: "Birthday 2026", relationship: "Friend" },
      "Occasion can only contain letters, spaces and basic punctuation.",
    ],
    ["an array body", [], "Send a JSON object with occasion and relationship."],
  ])("rejects %s with 400 and never calls the LLM", async (_, payload, message) => {
    const { response, calls } = await post(payload);

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: { code: "INVALID_INPUT", message } });
    expect(calls).toHaveLength(0);
  });

  it.each([
    ["accents", "Aniversário", "Mãe"],
    ["apostrophes and hyphens", "Mother's Day", "Step-father"],
    ["ampersands and commas", "Bread & butter, thanks", "Colleague"],
    ["exactly 2 and 40 characters", "Ok", "a".repeat(40)],
  ])("accepts %s", async (_, occasion, relationship) => {
    const { response } = await post({ occasion, relationship });

    expect(response.statusCode).toBe(200);
  });
});

describe("error envelope", () => {
  it("answers invalid JSON with 400", async () => {
    const { app } = appWithLlm();

    const response = await app.inject({
      method: "POST",
      url: "/v1/suggestions",
      headers: { ...authHeaders, "content-type": "application/json" },
      payload: '{"occasion": ',
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: { code: "INVALID_INPUT", message: "Request body is not valid JSON." },
    });
  });

  it("answers a body over 4 KB with 413", async () => {
    const { response, calls } = await post({
      occasion: "Birthday",
      relationship: "Friend",
      pad: "x".repeat(4200),
    });

    expect(response.statusCode).toBe(413);
    expect(response.json()).toEqual({
      error: { code: "PAYLOAD_TOO_LARGE", message: "Request body is too large." },
    });
    expect(calls).toHaveLength(0);
  });

  it("answers a non-JSON content type with 415", async () => {
    const { app } = appWithLlm();

    const response = await app.inject({
      method: "POST",
      url: "/v1/suggestions",
      headers: { ...authHeaders, "content-type": "application/xml" },
      payload: "<occasion>Birthday</occasion>",
    });

    expect(response.statusCode).toBe(415);
    expect(response.json()).toMatchObject({ error: { code: "UNSUPPORTED_MEDIA_TYPE" } });
  });

  it("answers an unknown route with 404", async () => {
    const { app } = appWithLlm();

    const response = await app.inject({ method: "GET", url: "/v1/nope", headers: authHeaders });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: { code: "NOT_FOUND", message: "Route not found." } });
  });

  it("answers an unexpected error with a generic 500 that leaks nothing", async () => {
    const { app } = appWithLlm();
    app.get("/boom", () => {
      throw new Error("database password is hunter2");
    });

    const response = await app.inject({ method: "GET", url: "/boom", headers: authHeaders });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: { code: "INTERNAL_ERROR", message: "Something went wrong. Please try again." },
    });
    expect(response.body).not.toContain("hunter2");
  });
});
