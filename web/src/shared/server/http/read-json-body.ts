import 'server-only';
import type { NextRequest } from 'next/server';
import { readCapped } from '../capped-stream';
import { BffError } from './bff-error';

// Same cap as the API's own body limit (16 KiB): a bigger body would be rejected there anyway,
// and refusing it here keeps it from being buffered and forwarded.
export const MAX_BODY_BYTES = 16 * 1024;

const JSON_TYPE = /^application\/json\s*(;|$)/i;

/** Reads a JSON body with a hard size cap; the cap is enforced while streaming, not after. */
export async function readJsonBody(request: NextRequest): Promise<unknown> {
  if (!JSON_TYPE.test(request.headers.get('content-type') ?? '')) {
    throw new BffError(415, 'UNSUPPORTED_MEDIA_TYPE');
  }
  // Fast path: an honest oversized Content-Length is refused before reading anything.
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    throw new BffError(413, 'PAYLOAD_TOO_LARGE');
  }
  if (request.body === null) throw new BffError(400, 'VALIDATION_ERROR');

  const bytes = await readCapped(request.body, MAX_BODY_BYTES);
  if (bytes === undefined) throw new BffError(413, 'PAYLOAD_TOO_LARGE');
  try {
    return JSON.parse(bytes.toString('utf8')) as unknown;
  } catch {
    throw new BffError(400, 'VALIDATION_ERROR');
  }
}
