import { z } from "zod";

import { errorBody, GENERIC_ERROR_MESSAGE } from "@/lib/api-errors";
import { loadServerEnv } from "@/lib/server-env";

const successSchema = z.object({
  suggestions: z.array(z.string()),
  source: z.enum(["llm", "fallback"]),
});

const errorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});

/** The first address in `x-forwarded-for`, set by the edge proxy in front of this app. */
function clientIp(request: Request): string | undefined {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || undefined;
}

/**
 * Proxies suggestion requests to the backend. The backend URL and the shared secret stay
 * server-side, and only bodies that match the API contract are forwarded.
 */
export async function POST(request: Request): Promise<Response> {
  const { backendUrl, internalApiKey, trustProxyHeaders } = loadServerEnv();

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
      body: await request.text(),
      signal: request.signal,
    });
  } catch (error) {
    console.error("Backend unreachable", error);
    return Response.json(
      errorBody("SERVICE_UNAVAILABLE", "The service is unavailable. Please try again in a moment."),
      { status: 503 },
    );
  }

  const body: unknown = await backendResponse.json().catch(() => null);
  const { status } = backendResponse;

  // Re-serialize the parsed data, so unexpected fields from the backend are dropped.
  const success = successSchema.safeParse(body);
  if (backendResponse.ok && success.success) {
    return Response.json(success.data, { status });
  }

  const clientError = errorSchema.safeParse(body);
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
