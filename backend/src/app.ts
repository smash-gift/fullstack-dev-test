import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createMemoryHistoryStore, type HistoryStore } from "./history.js";
import type { SuggestionProvider } from "./suggestions.js";
import { createSuggestionService } from "./suggestions.js";

type Input = { occasion: string; relationship: string };

function sendJson(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  let body = "";
  for await (const chunk of request) {
    body += chunk.toString();
    if (body.length > 8192) {
      throw new Error("Request body too large");
    }
  }
  return JSON.parse(body);
}

function validInput(value: unknown): value is Input {
  if (typeof value !== "object" || value === null) return false;
  const { occasion, relationship } = value as Record<string, unknown>;
  return [occasion, relationship].every(
    (field) =>
      typeof field === "string" &&
      field.trim().length >= 1 &&
      field.trim().length <= 60 &&
      !/[\x00-\x1F\x7F]/.test(field),
  );
}

export function createApp(
  provider: SuggestionProvider,
  allowedOrigin = process.env.FRONTEND_ORIGIN || "http://localhost:3000",
  historyStore: HistoryStore = createMemoryHistoryStore(),
) {
  const suggest = createSuggestionService(provider);
  return createServer(async (request, response) => {
    const origin = request.headers.origin;
    if (origin === allowedOrigin) {
      response.setHeader("Access-Control-Allow-Origin", origin);
      response.setHeader("Vary", "Origin");
      response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      response.setHeader("Access-Control-Allow-Headers", "Content-Type");
    }

    if (request.url !== "/api/suggestions" && request.url !== "/api/history") {
      sendJson(response, 404, { error: "Rota não encontrada." });
      return;
    }
    if (request.method === "OPTIONS") {
      response.writeHead(origin === allowedOrigin ? 204 : 403);
      response.end();
      return;
    }
    if (request.url === "/api/history") {
      if (request.method !== "GET") {
        response.setHeader("Allow", "GET, OPTIONS");
        sendJson(response, 405, { error: "Método não permitido." });
        return;
      }
      try {
        response.setHeader("Cache-Control", "no-store");
        sendJson(response, 200, { history: await historyStore.list() });
      } catch {
        sendJson(response, 500, { error: "Não foi possível carregar o histórico." });
      }
      return;
    }
    if (request.method !== "POST") {
      response.setHeader("Allow", "POST, OPTIONS");
      sendJson(response, 405, { error: "Método não permitido." });
      return;
    }
    if (request.headers["content-type"]?.split(";")[0] !== "application/json") {
      sendJson(response, 415, { error: "Envie JSON no corpo da requisição." });
      return;
    }

    let input: unknown;
    try {
      input = await readJson(request);
    } catch {
      sendJson(response, 400, { error: "JSON inválido ou muito grande." });
      return;
    }
    if (!validInput(input)) {
      sendJson(response, 400, {
        error: "Informe ocasião e relacionamento com 1 a 60 caracteres cada.",
      });
      return;
    }

    const occasion = input.occasion.trim();
    const relationship = input.relationship.trim();
    const result = await suggest(occasion, relationship);
    try {
      await historyStore.add(occasion, relationship, result);
    } catch {
      sendJson(response, 500, { error: "Não foi possível salvar as mensagens no histórico." });
      return;
    }
    sendJson(response, 200, result);
  });
}
