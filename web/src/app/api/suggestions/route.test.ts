// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "./route";

const suggestions = ["One.", "Two.", "Three."];

function clientRequest(body: unknown) {
  return new Request("http://localhost:3000/api/suggestions", {
    method: "POST",
    headers: { "content-type": "application/json" },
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
