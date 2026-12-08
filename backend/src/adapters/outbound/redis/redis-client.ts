import { createClient } from "redis";
import type { Logger } from "../../../application/ports/logger.js";

const PING_TIMEOUT_MS = 1000;

function buildClient(url: string) {
  return createClient({
    url,
    // Fail fast while disconnected instead of queueing commands: callers treat Redis errors as misses.
    disableOfflineQueue: true,
    socket: { connectTimeout: 2000 },
  });
}

export type RedisClient = ReturnType<typeof buildClient>;

export function createRedisClient(url: string, logger: Logger): RedisClient {
  const client = buildClient(url);
  // Without an error listener node-redis would crash the process on connection errors.
  client.on("error", (err: unknown) => logger.warn({ msg: "redis error", err }));
  return client;
}

/** Returns true only when Redis answers PING within the timeout. */
export async function pingRedis(client: RedisClient): Promise<boolean> {
  if (!client.isReady) return false;
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), PING_TIMEOUT_MS);
  });
  try {
    return await Promise.race([client.ping().then((reply) => reply === "PONG"), timeout]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
