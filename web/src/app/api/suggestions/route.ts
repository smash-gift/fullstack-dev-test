import type { ErrorResponse } from "@gift/contracts";
import { postSuggestions } from "@/server/backend-client";
import { clientIp } from "@/server/client-ip";

export async function POST(request: Request): Promise<Response> {
  const body = await request.text();
  try {
    const upstream = await postSuggestions({
      body,
      contentType: request.headers.get("content-type") ?? "application/json",
      clientIp: clientIp(request.headers),
    });
    return new Response(upstream.body, { status: upstream.status, headers: upstream.headers });
  } catch (error) {
    return unavailable(error);
  }
}

/** The cause stays in the server log; the client only gets the request id (SPEC §4.2). */
function unavailable(error: unknown): Response {
  const requestId = crypto.randomUUID();
  console.error(
    JSON.stringify({
      level: "error",
      msg: "backend unreachable",
      requestId,
      cause: error instanceof Error ? error.name : "unknown",
    }),
  );
  const payload: ErrorResponse = {
    error: { code: "UPSTREAM_UNAVAILABLE", message: "Service temporarily unavailable" },
    requestId,
  };
  return Response.json(payload, { status: 503, headers: { "x-request-id": requestId } });
}
