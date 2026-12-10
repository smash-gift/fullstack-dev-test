/**
 * A stand-in for the OpenAI Responses API, for end-to-end tests only. The backend runs its real
 * OpenAI adapter against it (through OPENAI_BASE_URL), so no key, network or quota is needed and
 * the answers are deterministic.
 *
 * The behavior depends on the occasion in the request:
 * - an occasion containing "outage" gets a 500, so the backend serves fallback suggestions;
 * - anything else gets three messages that name the occasion and relationship.
 */
import { createServer } from "node:http";

import { z } from "zod";

import { mockSuggestions } from "./mock-data";

const port = Number(process.env.MOCK_OPENAI_PORT ?? 4199);

const giftRequestSchema = z.object({ occasion: z.string(), relationship: z.string() });

/** The backend sends the occasion and relationship as a JSON object in the user input. */
const responsesBodySchema = z.object({
  input: z.string().transform((input) => giftRequestSchema.parse(JSON.parse(input))),
});

function completedResponse(text: string) {
  return {
    id: "resp_e2e",
    object: "response",
    created_at: Math.floor(Date.now() / 1000),
    status: "completed",
    model: "mock",
    output: [
      {
        type: "message",
        id: "msg_e2e",
        role: "assistant",
        status: "completed",
        content: [{ type: "output_text", text, annotations: [] }],
      },
    ],
  };
}

const server = createServer((request, response) => {
  if (request.method !== "POST" || !request.url?.endsWith("/responses")) {
    response.writeHead(404).end();
    return;
  }

  let raw = "";
  request.on("data", (chunk: Buffer) => (raw += chunk.toString()));
  request.on("end", () => {
    const { occasion, relationship } = responsesBodySchema.parse(JSON.parse(raw)).input;
    response.setHeader("content-type", "application/json");

    if (occasion.toLowerCase().includes("outage")) {
      response.writeHead(500).end(JSON.stringify({ error: { message: "Mock outage" } }));
      return;
    }

    const text = JSON.stringify({ suggestions: mockSuggestions(occasion, relationship) });
    response.writeHead(200).end(JSON.stringify(completedResponse(text)));
  });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Mock OpenAI listening on http://127.0.0.1:${port}`);
});
