import 'server-only';
import { BffError } from '../http/bff-error';
import { isPlainObject } from '../json';
import type { UpstreamReply } from './post-to-api';

const CODE = /^[A-Z][A-Z0-9_]{0,63}$/;
const REQUEST_ID = /^[A-Za-z0-9_-]{1,64}$/;
// RFC 9110 delta-seconds. The HTTP-date form is not produced by our API and a free-form value
// could carry CR/LF or junk.
const DELTA_SECONDS = /^\d{1,9}$/;

// Statuses whose meaning is the same for the browser as for the API: bad input, missing/invalid
// session, forbidden, conflict, too large, wrong type, unprocessable, throttled, "try later"
// (auth backend down). Everything else (404/405 = a routing bug between us, 3xx, other 5xx) is the
// API's own trouble and collapses into 502.
const PASS_THROUGH = new Set([400, 401, 403, 409, 413, 415, 422, 429, 503]);

/**
 * Maps a non-success API answer to what the browser may see. Only the status (when meaningful),
 * a code that looks like an identifier, a short request id and a numeric Retry-After survive; the
 * upstream message and every other field are dropped.
 */
export function toBffError(reply: UpstreamReply): BffError {
  if (!PASS_THROUGH.has(reply.status)) return new BffError(502, 'UPSTREAM_ERROR');

  const envelope = isPlainObject(reply.body) ? reply.body : {};
  const error = isPlainObject(envelope.error) ? envelope.error : {};
  const code = typeof error.code === 'string' && CODE.test(error.code) ? error.code : undefined;
  const requestId =
    typeof envelope.requestId === 'string' && REQUEST_ID.test(envelope.requestId)
      ? envelope.requestId
      : undefined;
  const retryAfter =
    reply.retryAfter !== null && DELTA_SECONDS.test(reply.retryAfter)
      ? reply.retryAfter
      : undefined;
  return new BffError(
    reply.status,
    code ?? (reply.status === 400 ? 'VALIDATION_ERROR' : 'UPSTREAM_ERROR'),
    { requestId, retryAfter },
  );
}
