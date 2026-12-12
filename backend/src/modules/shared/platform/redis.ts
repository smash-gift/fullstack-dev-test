import { Redis } from 'ioredis';
import type { AppConfig } from './config.js';

// Upper bound for any single Redis command. The cache and quota are fail-open, which only works
// if a broken Redis is reported fast: a hung command is an outage of the whole endpoint, not a
// failure the use case can absorb. 200 ms is far above a healthy LAN round trip (~1 ms).
export const REDIS_COMMAND_TIMEOUT_MS = 200;

type RedisConfig = Pick<AppConfig, 'REDIS_URL'>;

export interface RedisClientOptions {
  // Called on connection errors. ioredis emits 'error' on every failed (re)connect and a client
  // without a listener would turn that into an unhandled error event that kills the process.
  // Receives the error name and, when present, its code (ECONNREFUSED, ETIMEDOUT...), never the
  // message: messages can embed the URL (and its password).
  readonly onError?: (details: { readonly name: string; readonly code?: string }) => void;
  readonly commandTimeoutMs?: number;
}

/**
 * Builds the shared ioredis client. Connection starts in the background and never blocks boot.
 *
 * - `enableOfflineQueue: false`: while disconnected, commands reject immediately instead of
 *   waiting in memory for a reconnect that may never come (fail-fast contract of the ports).
 * - `maxRetriesPerRequest: 1`: a command is retried at most once after a connection drop.
 * - `retryStrategy`: reconnects forever with a capped linear backoff, so Redis coming back is
 *   picked up without a restart.
 */
export function createRedisClient(config: RedisConfig, options: RedisClientOptions = {}): Redis {
  const client = new Redis(config.REDIS_URL, {
    commandTimeout: options.commandTimeoutMs ?? REDIS_COMMAND_TIMEOUT_MS,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    retryStrategy: (attempt) => Math.min(attempt * 100, 2000),
  });
  client.on('error', (error: Error) => {
    const code = (error as { code?: unknown }).code;
    options.onError?.({ name: error.name, ...(typeof code === 'string' && { code }) });
  });
  return client;
}
