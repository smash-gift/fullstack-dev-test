import { randomUUID } from 'node:crypto';
import type { FastifyServerOptions } from 'fastify';
import type { AppConfig } from './config.js';

type LoggerOptions = Exclude<FastifyServerOptions['logger'], boolean | undefined>;

// Accepts UUIDs and typical trace ids but rejects anything with whitespace, quotes or newlines,
// so a client-supplied id can never forge or break log lines.
const SAFE_REQUEST_ID = /^[A-Za-z0-9-]{1,64}$/;

export const REQUEST_ID_HEADER = 'x-request-id';

export function generateRequestId(incoming: unknown): string {
  return typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
}

interface LoggedRequest {
  method?: string;
  url?: string;
}

/** Options for Fastify's built-in pino logger (kept as plain data: no direct pino import). */
export function buildLoggerOptions(config: Pick<AppConfig, 'LOG_LEVEL' | 'REPLICA_ID'>) {
  return {
    level: config.LOG_LEVEL,
    // replicaId on every line lets us tell replicas apart in aggregated logs.
    base: { replicaId: config.REPLICA_ID },
    serializers: {
      // Only method and path: the query string can carry user free text, which must never be
      // logged. requestId is already a binding of the request child logger.
      req: (req: LoggedRequest) => ({ method: req.method, url: req.url?.split('?')[0] }),
    },
    redact: {
      paths: [
        // The config object is the realistic leak: `log.info(config)` (top level) or nested.
        'GEMINI_API_KEY',
        '*.GEMINI_API_KEY',
        // Defence in depth: the req serializer above does not log headers at all.
        'req.headers.cookie',
        'req.headers.authorization',
      ],
      censor: '[redacted]',
    },
  } satisfies LoggerOptions;
}
