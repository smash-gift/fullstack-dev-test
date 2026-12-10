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

/**
 * Proxies suggestion requests to the backend, keeping its URL server-side. Only bodies that
 * match the API contract are forwarded; anything else becomes a generic error.
 */
export async function POST(request: Request): Promise<Response> {
  const { backendUrl } = loadServerEnv();

  let backendResponse: Response;
  try {
    backendResponse = await fetch(`${backendUrl}/v1/suggestions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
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

  // Re-serialize the parsed data, so unexpected fields from the backend are dropped.
  const success = successSchema.safeParse(body);
  if (backendResponse.ok && success.success) {
    return Response.json(success.data, { status: backendResponse.status });
  }
  const clientError = errorSchema.safeParse(body);
  if (backendResponse.status >= 400 && backendResponse.status < 500 && clientError.success) {
    return Response.json(clientError.data, { status: backendResponse.status });
  }

  console.error("Unexpected backend response", backendResponse.status);
  return Response.json(errorBody("INTERNAL_ERROR", GENERIC_ERROR_MESSAGE), { status: 502 });
}
