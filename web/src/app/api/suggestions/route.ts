import { loadServerEnv } from "@/lib/server-env";

/** Proxies suggestion requests to the backend, keeping its URL server-side. */
export async function POST(request: Request): Promise<Response> {
  const { backendUrl } = loadServerEnv();

  const backendResponse = await fetch(`${backendUrl}/v1/suggestions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: await request.text(),
    signal: request.signal,
  });

  return new Response(backendResponse.body, {
    status: backendResponse.status,
    headers: { "content-type": "application/json" },
  });
}
