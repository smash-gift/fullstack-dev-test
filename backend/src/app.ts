import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";
import { createMemoryHistoryStore, type HistoryStore } from "./history.js";
import type { SuggestionProvider } from "./suggestions.js";
import { createSuggestionService } from "./suggestions.js";

type Input = { occasion: string; relationship: string };

const requestBodyLimit = 8192;
const defaultRequestTimeoutMs = 10_000;
const defaultRateLimitWindowMs = 60_000;
const defaultRateLimitMaxRequests = 20;

type RateLimitEntry = { count: number; resetAt: number };
type AppOptions = {
  historyToken?: string;
  rateLimitMaxRequests?: number;
  rateLimitWindowMs?: number;
  requestTimeoutMs?: number;
};

function sendJson(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  let body = "";
  let totalBytes = 0;
  for await (const chunk of request) {
    const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
    totalBytes += buffer.length;
    if (totalBytes > requestBodyLimit) {
      throw new Error("Request body too large");
    }
    body += buffer.toString("utf8");
  }
  return JSON.parse(body);
}

function requestIp(request: IncomingMessage) {
  const forwarded = request.headers["x-forwarded-for"];
  const value = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return value?.split(",")[0]?.trim() || request.socket.remoteAddress || "unknown";
}

function createRateLimiter(maxRequests: number, windowMs: number) {
  const entries = new Map<string, RateLimitEntry>();
  return (key: string) => {
    const now = Date.now();
    const current = entries.get(key);
    if (!current || current.resetAt <= now) {
      if (entries.size > 5000) {
        for (const [entryKey, value] of entries) {
          if (value.resetAt <= now) entries.delete(entryKey);
        }
      }
      entries.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    if (current.count >= maxRequests) return false;
    current.count += 1;
    return true;
  };
}

function authorizedHistoryRequest(request: IncomingMessage, historyToken?: string) {
  if (!historyToken) return true;
  const header = request.headers.authorization;
  const provided = typeof header === "string" && header.startsWith("Bearer ")
    ? header.slice("Bearer ".length)
    : "";
  if (!provided) return false;
  const expected = createHash("sha256").update(historyToken).digest();
  const actual = createHash("sha256").update(provided).digest();
  return timingSafeEqual(expected, actual);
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
  options: AppOptions = {},
) {
  const suggest = createSuggestionService(provider);
  const historyToken = options.historyToken ?? process.env.HISTORY_ACCESS_TOKEN;
  const allowRequest = createRateLimiter(
    options.rateLimitMaxRequests ?? defaultRateLimitMaxRequests,
    options.rateLimitWindowMs ?? defaultRateLimitWindowMs,
  );
  const requestTimeoutMs = options.requestTimeoutMs ?? defaultRequestTimeoutMs;
  return createServer(async (request, response) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    request.setTimeout(requestTimeoutMs, () => {
      if (!response.headersSent) {
        sendJson(response, 408, { error: "Tempo limite da requisiǜo excedido." });
      }
      request.destroy();
    });
    const origin = request.headers.origin;
    if (origin === allowedOrigin) {
      response.setHeader("Access-Control-Allow-Origin", origin);
      response.setHeader("Vary", "Origin");
      response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      response.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    }

    if (request.method === "OPTIONS") {
      response.writeHead(origin === allowedOrigin ? 204 : 403);
      response.end();
      return;
    }
    if (!allowRequest(`${requestIp(request)}:${request.method}:${request.url ?? ""}`)) {
      response.setHeader("Retry-After", "60");
      sendJson(response, 429, { error: "Muitas requisi\u00e7\u00f5es. Tente novamente em instantes." });
      return;
    }
    if (request.url !== "/api/suggestions" && request.url !== "/api/history") {
      sendJson(response, 404, { error: "Rota n\u00e3o encontrada." });
      return;
    }
    if (request.url === "/api/history") {
      if (request.method !== "GET") {
        response.setHeader("Allow", "GET, OPTIONS");
        sendJson(response, 405, { error: "Método não permitido." });
        return;
      }
      if (!authorizedHistoryRequest(request, historyToken)) {
        sendJson(response, 401, { error: "Acesso ao hist��rico nǜo autorizado." });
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
      console.warn("Failed to persist suggestion history");
    }
    sendJson(response, 200, result);
  });
}
