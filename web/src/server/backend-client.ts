import "server-only";
import { getServerEnv } from "./env";

export const BACKEND_TIMEOUT_MS = 9000;

/** The only backend response headers the browser needs (SPEC §4.2). */
const FORWARDED_RESPONSE_HEADERS = ["content-type", "retry-after", "x-request-id", "x-cache"];

export interface BackendRequest {
  body: string;
  contentType: string;
  clientIp?: string;
}

export interface BackendResponse {
  status: number;
  body: string;
  headers: Headers;
}

/** Rejects when the backend cannot be reached or does not answer in time. */
export async function postSuggestions({
  body,
  contentType,
  clientIp,
}: BackendRequest): Promise<BackendResponse> {
  const { API_BASE_URL } = getServerEnv();
  const headers = new Headers({ "content-type": contentType });
  if (clientIp) headers.set("x-forwarded-for", clientIp);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BACKEND_TIMEOUT_MS);
  try {
    const response = await fetch(`${API_BASE_URL.replace(/\/+$/, "")}/suggestions`, {
      method: "POST",
      headers,
      body,
      cache: "no-store",
      signal: controller.signal,
    });
    const forwarded = new Headers();
    for (const name of FORWARDED_RESPONSE_HEADERS) {
      const value = response.headers.get(name);
      if (value !== null) forwarded.set(name, value);
    }
    // The timeout also covers reading the body.
    return { status: response.status, body: await response.text(), headers: forwarded };
  } finally {
    clearTimeout(timer);
  }
}
