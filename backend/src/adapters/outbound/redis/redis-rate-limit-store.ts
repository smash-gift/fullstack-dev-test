import type { Options } from "express-rate-limit";
import { RedisStore, type RedisReply } from "rate-limit-redis";
import type { RedisClient } from "./redis-client.js";

/** Keeps a connected but unresponsive Redis from stalling requests. */
const COMMAND_TIMEOUT_MS = 500;

async function withTimeout<T>(command: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("Redis command timed out")), COMMAND_TIMEOUT_MS);
  });
  try {
    return await Promise.race([command, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

class LazyScriptRedisStore extends RedisStore {
  /**
   * The base class uploads its Lua scripts here, which fails while Redis is not connected yet.
   * That is safe to ignore: each hit re-uploads a missing script, so the store recovers by itself,
   * and connection errors are already logged by the Redis client.
   */
  override async init(options: Options): Promise<void> {
    await super.init(options).catch(() => undefined);
  }
}

export function createRedisRateLimitStore(
  client: RedisClient,
  prefix = "rl:suggestions:",
): RedisStore {
  return new LazyScriptRedisStore({
    prefix,
    sendCommand: (...args: string[]) => withTimeout(client.sendCommand<RedisReply>(args)),
  });
}
