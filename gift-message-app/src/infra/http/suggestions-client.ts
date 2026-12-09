import 'server-only';
import { readServerEnv } from '@/infra/config/env';
import { logError } from '@/infra/logging/server-logger';

// Above the API's own budget (12 s), so its fallback can still answer.
const TIMEOUT_MS = 15_000;

export type SuggestionsApiReply = {
  status: number;
  body: unknown;
  retryAfter: string | null;
};

type CallContext = { authorization: string; requestId: string };

// undefined when the API cannot be reached or does not answer in time; the
// cause goes to the log, never to the caller.
export async function callSuggestionsApi(
  body: unknown,
  context: CallContext,
): Promise<SuggestionsApiReply | undefined> {
  try {
    return await post(body, context);
  } catch (error) {
    logError('suggestions API unreachable', {
      requestId: context.requestId,
      cause: causeOf(error),
    });
    return undefined;
  }
}

async function post(
  body: unknown,
  { authorization, requestId }: CallContext,
): Promise<SuggestionsApiReply> {
  // A plain timer, unlike AbortSignal.timeout, can be faked in tests.
  const controller = new AbortController();
  const timer = setTimeout(
    () =>
      controller.abort(
        new DOMException(`No answer in ${TIMEOUT_MS} ms.`, 'TimeoutError'),
      ),
    TIMEOUT_MS,
  );
  try {
    const response = await fetch(readServerEnv().SUGGESTIONS_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authorization,
        'x-request-id': requestId,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    // Read as text, so a timeout or a broken stream rejects like the call does.
    const text = await response.text();
    return {
      status: response.status,
      body: parseJson(text),
      retryAfter: response.headers.get('Retry-After'),
    };
  } finally {
    clearTimeout(timer);
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// fetch hides the network error (refused, DNS) in `cause`.
function causeOf(error: unknown): string {
  if (error instanceof Error && error.cause) {
    return `${String(error)} (${String(error.cause)})`;
  }
  return String(error);
}
