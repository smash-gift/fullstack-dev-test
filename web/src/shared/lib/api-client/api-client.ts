import { ApiError, parseErrorEnvelope } from './api-error';

export interface RequestOptions<T> {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** JSON-serialised. */
  body?: unknown;
  /** Turns the untyped JSON into T (a zod `schema.parse` fits); throws on shape mismatch. */
  parse: (data: unknown) => T;
  signal?: AbortSignal;
}

export interface ApiClientOptions {
  /** Per-request deadline. Slightly above the BFF's own upstream deadline (15 s, task 9.2). */
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const DEFAULT_TIMEOUT_MS = 20_000;
const PROBE_ORIGIN = 'http://same-origin.invalid';

/**
 * Same-origin BFF paths only. The path is normalised first (`/api/../x` becomes `/x`, a leading
 * backslash or `//` becomes another origin) and the NORMALISED form must still be an `/api/`
 * route, so no spelling of the path can escape the BFF. The normalised form is what gets fetched.
 */
function normaliseBffPath(path: string): string {
  const url = new URL(path, PROBE_ORIGIN);
  if (url.origin !== PROBE_ORIGIN || !url.pathname.startsWith('/api/')) {
    throw new TypeError(`api-client only calls same-origin /api/ routes, got "${path}"`);
  }
  return url.pathname + url.search;
}

/**
 * Tiny browser-side fetch wrapper. It deliberately has no base URL: the API URL is server-only
 * (see shared/config/server-env.ts) and the browser talks to the BFF on its own origin, which is
 * also what keeps `connect-src 'self'` enough and the session cookie host-only.
 */
export function createApiClient({
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = (...args) => fetch(...args),
}: ApiClientOptions = {}) {
  async function request<T>(path: string, options: RequestOptions<T>): Promise<T> {
    const target = normaliseBffPath(path);
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal =
      options.signal === undefined ? timeout : AbortSignal.any([options.signal, timeout]);

    /**
     * A deadline or cancellation can strike while connecting OR while the body streams, so both
     * awaits share one translation. Returns what to throw, or undefined when the failure was
     * neither (a genuine network/parse problem).
     */
    const interruption = (cause: unknown): unknown => {
      // Caller cancellation is not an error to translate: let the AbortError through.
      if (options.signal?.aborted === true) return cause;
      if (timeout.aborted) {
        return new ApiError({ status: 0, code: 'TIMEOUT', message: 'The request took too long.' });
      }
      return undefined;
    };

    let response: Response;
    try {
      response = await fetchImpl(target, {
        method: options.method ?? 'GET',
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
          ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal,
      });
    } catch (cause) {
      const interrupted = interruption(cause);
      if (interrupted !== undefined) throw interrupted; // eslint-disable-line @typescript-eslint/only-throw-error -- the caller's own abort reason
      throw new ApiError({
        status: 0,
        code: 'NETWORK_ERROR',
        message: 'Could not reach the server.',
      });
    }

    let json: unknown;
    try {
      json = await response.json();
    } catch (cause) {
      const interrupted = interruption(cause);
      if (interrupted !== undefined) throw interrupted; // eslint-disable-line @typescript-eslint/only-throw-error -- the caller's own abort reason
      json = undefined; // not JSON (proxy or crash page): handled below by status
    }

    if (!response.ok) {
      const envelope = parseErrorEnvelope(json);
      throw new ApiError({
        status: response.status,
        code: envelope?.code ?? 'UNKNOWN',
        message: envelope?.message ?? 'Unexpected error.',
        ...(envelope?.requestId === undefined ? {} : { requestId: envelope.requestId }),
      });
    }

    try {
      return options.parse(json);
    } catch {
      throw new ApiError({
        status: response.status,
        code: 'INVALID_RESPONSE',
        message: 'The server answered with an unexpected format.',
      });
    }
  }

  return { request };
}

export type ApiClient = ReturnType<typeof createApiClient>;
