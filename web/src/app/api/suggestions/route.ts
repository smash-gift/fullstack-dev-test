import type { ErrorResponse } from "@gift/contracts";
import { postSuggestions } from "@/server/backend-client";
import { clientIp } from "@/server/client-ip";
import { ServerConfigError } from "@/server/env";

/** Why the backend could not answer: logged on the server, never sent to the client. */
type Cause = "request_body" | "config" | "timeout" | "network";

export async function POST(request: Request): Promise<Response> {
  let body: string;
  try {
    body = await request.text();
  } catch {
    return unavailable("request_body");
  }
  try {
    const upstream = await postSuggestions({
      body,
      contentType: request.headers.get("content-type") ?? "application/json",
      clientIp: clientIp(request.headers),
    });
    return new Response(upstream.body, { status: upstream.status, headers: upstream.headers });
  } catch (error) {
    return unavailable(causeOf(error));
  }
}

function causeOf(error: unknown): Cause {
  if (error instanceof ServerConfigError) return "config";
  if (error instanceof Error && error.name === "AbortError") return "timeout";
  return "network";
}

/** The cause stays in the server log; the client only gets the request id (SPEC §4.2). */
function unavailable(cause: Cause): Response {
  const requestId = crypto.randomUUID();
  console.error(JSON.stringify({ level: "error", msg: "backend unreachable", requestId, cause }));
  const payload: ErrorResponse = {
    error: { code: "UPSTREAM_UNAVAILABLE", message: "Service temporarily unavailable" },
    requestId,
  };
  return Response.json(payload, { status: 503, headers: { "x-request-id": requestId } });
}
