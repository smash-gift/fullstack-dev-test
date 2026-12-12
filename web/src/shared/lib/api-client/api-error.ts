/** Codes the client itself produces; anything else comes from the API error envelope. */
export type ClientErrorCode = 'TIMEOUT' | 'NETWORK_ERROR' | 'INVALID_RESPONSE' | 'UNKNOWN';

/**
 * Typed failure of a BFF call.
 *
 * UI contract: show copy chosen by `code` (a closed, translatable vocabulary), NEVER `message`.
 * `message` is server-provided free text (or a client fallback) kept for logs and diagnostics;
 * rendering it would leak backend wording to users and bypass localisation. `requestId` is safe
 * to show as a support reference. `status` is 0 when no HTTP response exists (timeout, network).
 * `requestId` is the server correlation id from the `{requestId, error:{code,message}}` envelope,
 * handy to quote in a support request.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | undefined;

  constructor(init: { status: number; code: string; message: string; requestId?: string }) {
    super(init.message);
    this.name = 'ApiError';
    this.status = init.status;
    this.code = init.code;
    this.requestId = init.requestId;
  }
}

/** Reads the API error envelope defensively: a proxy or crash page may answer with anything. */
export function parseErrorEnvelope(
  body: unknown,
): { requestId: string | undefined; code: string; message: string } | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const { requestId, error } = body as { requestId?: unknown; error?: unknown };
  if (typeof error !== 'object' || error === null) return undefined;
  const { code, message } = error as { code?: unknown; message?: unknown };
  if (typeof code !== 'string' || typeof message !== 'string') return undefined;
  return { requestId: typeof requestId === 'string' ? requestId : undefined, code, message };
}
