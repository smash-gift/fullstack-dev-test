export interface RedisErrorLoggerOptions {
  readonly intervalMs?: number;
  readonly now?: () => number;
}

// ioredis emits 'error' on every failed reconnect (every ~2 s during an outage). Log one warn per
// interval so an outage is visible without flooding the logs. Only name and code are logged:
// messages can embed the Redis URL and its password.
export function createRedisErrorLogger(
  log: { warn(fields: Record<string, string>, message: string): void },
  { intervalMs = 10_000, now = Date.now }: RedisErrorLoggerOptions = {},
): (details: { readonly name: string; readonly code?: string }) => void {
  let last = Number.NEGATIVE_INFINITY;
  return ({ name, code }) => {
    const at = now();
    if (at - last < intervalMs) return;
    last = at;
    log.warn({ event: 'redis_error', name, ...(code !== undefined && { code }) }, 'redis error');
  };
}
