import 'server-only';
import { getServerEnv } from '../../config/server-env';
import { readCapped } from '../capped-stream';
import { BffError } from '../http/bff-error';

export const UPSTREAM_TIMEOUT_MS = 15_000;
// Upstream bodies here are small JSON envelopes; anything bigger is not the API we know.
export const MAX_REPLY_BYTES = 256 * 1024;

export interface UpstreamReply {
  readonly status: number;
  readonly retryAfter: string | null;
  /** Parsed JSON, or undefined when the body was empty, not JSON or too large. */
  readonly body: unknown;
}

/**
 * One POST to the API with a 15 s budget covering connect, headers AND body. AbortController +
 * setTimeout rather than AbortSignal.timeout so the budget is observable under fake timers.
 * Network failures and timeouts become friendly 502/504s; the underlying cause (hostnames, ports)
 * is never attached to the error, only its name for the server log.
 */
export async function postToApi(
  path: string,
  init: { headers: Headers; body?: string },
): Promise<UpstreamReply> {
  // Outside the try on purpose: a missing or malformed API_URL is OUR misconfiguration, so it
  // must surface as a logged 500, not be disguised as an upstream outage.
  const url = `${getServerEnv().API_URL.replace(/\/+$/, '')}${path}`;

  const controller = new AbortController();
  const state = { timedOut: false };
  const timer = setTimeout(() => {
    state.timedOut = true;
    controller.abort();
  }, UPSTREAM_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: init.headers,
      body: init.body,
      cache: 'no-store',
      // A redirect from the API would replay the Bearer token elsewhere; none is expected.
      redirect: 'manual',
      signal: controller.signal,
    });
    const bytes = await readCapped(response.body, MAX_REPLY_BYTES);
    return {
      status: response.status,
      retryAfter: response.headers.get('retry-after'),
      body: bytes === undefined ? undefined : parseJson(bytes.toString('utf8')),
    };
  } catch (error) {
    const causeName = error instanceof Error ? error.name : typeof error;
    throw state.timedOut
      ? new BffError(504, 'GATEWAY_TIMEOUT', { causeName })
      : new BffError(502, 'UPSTREAM_ERROR', { causeName });
  } finally {
    clearTimeout(timer);
  }
}

function parseJson(text: string): unknown {
  if (text === '') return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}
