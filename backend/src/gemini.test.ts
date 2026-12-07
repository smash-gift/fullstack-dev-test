import assert from "node:assert/strict";
import { test } from "node:test";
import { createGeminiProvider } from "./gemini.js";

test("sends the Gemini key only in the server request and parses suggestions", async () => {
  const request = (async (url: string | URL | Request, init?: RequestInit) => {
    assert.match(String(url), /gemini-3\.5-flash-lite:generateContent$/);
    assert.equal(new Headers(init?.headers).get("x-goog-api-key"), "test-key");
    const body = JSON.parse(String(init?.body)) as {
      contents: Array<{ parts: Array<{ text: string }> }>;
    };
    assert.deepEqual(JSON.parse(body.contents[0].parts[0].text), {
      occasion: "Aniversário",
      relationship: "Amigo(a)",
    });
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({
        suggestions: ["Feliz aniversário!", "Que seu dia seja especial!"],
      }) }] } }],
    }), { status: 200 });
  }) as typeof fetch;

  const provider = createGeminiProvider("test-key", "gemini-3.5-flash-lite", request);
  assert.deepEqual(await provider("Aniversário", "Amigo(a)"), [
    "Feliz aniversário!",
    "Que seu dia seja especial!",
  ]);
});
