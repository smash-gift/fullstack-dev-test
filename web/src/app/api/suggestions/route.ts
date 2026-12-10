import { z } from "zod";

import { errorBody, GENERIC_ERROR_MESSAGE } from "@/lib/api-errors";
import { loadServerEnv } from "@/lib/server-env";

const successSchema = z.object({
  suggestions: z.array(z.object({ id: z.string(), text: z.string() })),
  source: z.enum(["bank", "llm", "fallback"]),
});

const errorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});

// Fits the occasion, the relationship and up to 100 seen message ids.
const MAX_BODY_BYTES = 4096;

/**
 * The client address as seen by the edge proxy in front of this app: the last entry of
 * `x-forwarded-for`. Proxies that append keep any client-forged entries to the left of it,
 * and proxies that overwrite leave only this one.
 */
function clientIp(request: Request): string | undefined {
  return request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || undefined;
}

/** Reads the body, giving up as soon as it grows past the limit. */
async function readBody(request: Request): Promise<string | undefined> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return undefined;
  if (!request.body) return "";

  const chunks: Uint8Array[] = [];
  let size = 0;
  // Leaving the loop early cancels the stream, so an oversized body is never read in full.
  for await (const chunk of request.body) {
    size += chunk.byteLength;
    if (size > MAX_BODY_BYTES) return undefined;
    chunks.push(chunk);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/**
 * Proxies suggestion requests to the backend. The backend URL and the shared secret stay
 * server-side, and only bodies that match the API contract are forwarded.
 */
export async function POST(request: Request): Promise<Response> {
  const { backendUrl, internalApiKey, trustProxyHeaders } = loadServerEnv();

  // Requiring JSON forces a CORS preflight for cross-site fetches, which this route does not
  // answer, so other websites cannot make their visitors' browsers spend our LLM budget.
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return Response.json(errorBody("UNSUPPORTED_MEDIA_TYPE", "Send the request body as JSON."), {
      status: 415,
    });
  }
  const body = await readBody(request);
  if (body === undefined) {
    return Response.json(errorBody("PAYLOAD_TOO_LARGE", "Request body is too large."), {
      status: 413,
    });
  }

  const headers = new Headers({ "content-type": "application/json", "x-api-key": internalApiKey });
  // Without a trusted edge proxy the header could be forged by the browser, so it is not sent
  // and the backend counts every request against this app's own address.
  const ip = trustProxyHeaders ? clientIp(request) : undefined;
  if (ip) headers.set("x-forwarded-for", ip);

  let backendResponse: Response;
  try {
    backendResponse = await fetch(`${backendUrl}/v1/suggestions`, {
      method: "POST",
      headers,
      body,
      signal: request.signal,
    });
  } catch (error) {
    console.error("Backend unreachable", error);
    return Response.json(
      errorBody("SERVICE_UNAVAILABLE", "The service is unavailable. Please try again in a moment."),
      { status: 503 },
    );
  }

  const responseBody: unknown = await backendResponse.json().catch(() => null);
  const { status } = backendResponse;

  // Re-serialize the parsed data, so unexpected fields from the backend are dropped.
  const success = successSchema.safeParse(responseBody);
  if (backendResponse.ok && success.success) {
    return Response.json(success.data, { status });
  }

  const clientError = errorSchema.safeParse(responseBody);
  if (status === 429 && clientError.success) {
    const retryAfter = backendResponse.headers.get("retry-after");
    return Response.json(clientError.data, {
      status,
      headers: retryAfter ? { "retry-after": retryAfter } : undefined,
    });
  }
  // A 401 means this app and the backend disagree on the secret: a deployment problem,
  // not something the person can fix, so it is reported like any other server failure.
  if (status >= 400 && status < 500 && status !== 401 && clientError.success) {
    return Response.json(clientError.data, { status });
  }

  console.error("Unexpected backend response", status);
  return Response.json(errorBody("INTERNAL_ERROR", GENERIC_ERROR_MESSAGE), { status: 502 });
}
