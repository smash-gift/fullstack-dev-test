import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createConnection, createServer, type AddressInfo, type Socket } from "node:net";
import type { Options } from "express-rate-limit";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { silentLogger } from "../../../../test/helpers/silent-logger.js";
import { createRedisClient, type RedisClient } from "./redis-client.js";
import { createRedisRateLimitStore } from "./redis-rate-limit-store.js";

const options = { windowMs: 60_000 } as Options;

async function collectUnhandled(run: () => Promise<void>): Promise<unknown[]> {
  const unhandled: unknown[] = [];
  const listener = (reason: unknown) => void unhandled.push(reason);
  process.on("unhandledRejection", listener);
  try {
    await run();
    await new Promise((resolve) => setTimeout(resolve, 20));
  } finally {
    process.off("unhandledRejection", listener);
  }
  return unhandled;
}

describe("createRedisRateLimitStore without a connection", () => {
  it("initializes quietly and rejects each hit so the limiter can let it pass", async () => {
    const unhandled = await collectUnhandled(async () => {
      const client = createRedisClient("redis://localhost:1", silentLogger());
      const store = createRedisRateLimitStore(client);
      await expect(Promise.resolve(store.init?.(options))).resolves.toBeUndefined();
      await expect(store.increment("ip")).rejects.toThrow();
      await expect(store.increment("ip")).rejects.toThrow();
    });
    expect(unhandled).toEqual([]);
  });

  it("rejects a hit when a connected Redis stops answering", async () => {
    vi.useFakeTimers();
    try {
      const hung = { sendCommand: () => new Promise<never>(() => undefined) };
      const store = createRedisRateLimitStore(hung as unknown as RedisClient);
      void store.init?.(options);
      const hit = expect(store.increment("ip")).rejects.toThrow("timed out");
      await vi.advanceTimersByTimeAsync(1000);
      await hit;
    } finally {
      vi.useRealTimers();
    }
  });

  it("uses rl:suggestions: as the default prefix", () => {
    const store = createRedisRateLimitStore(
      createRedisClient("redis://localhost:1", silentLogger()),
    );
    expect(store.prefix).toBe("rl:suggestions:");
  });
});

describe.skipIf(!process.env.REDIS_URL)("createRedisRateLimitStore (Redis)", () => {
  const prefix = `test:rl:${randomUUID()}:`;
  let client: RedisClient;

  beforeAll(async () => {
    client = createRedisClient(process.env.REDIS_URL!, silentLogger());
    await client.connect();
  });

  afterAll(async () => {
    const keys = await client.keys(`${prefix}*`);
    if (keys.length > 0) await client.del(keys);
    await client.close();
  });

  it("counts hits per key within the window", async () => {
    const store = createRedisRateLimitStore(client, prefix);
    await store.init?.(options);
    expect((await store.increment("a")).totalHits).toBe(1);
    const second = await store.increment("a");
    expect(second.totalHits).toBe(2);
    expect(second.resetTime!.getTime() - Date.now()).toBeGreaterThan(50_000);
    expect((await store.increment("b")).totalHits).toBe(1);
    expect(await client.get(`${prefix}a`)).toBe("2");
    await store.resetKey("a");
    expect((await store.increment("a")).totalHits).toBe(1);
  });

  it("works when created before connect() resolves", async () => {
    const early = createRedisClient(process.env.REDIS_URL!, silentLogger());
    const unhandled = await collectUnhandled(async () => {
      const connecting = early.connect();
      const store = createRedisRateLimitStore(early, prefix);
      await store.init?.(options);
      await connecting;
      expect((await store.increment("early")).totalHits).toBe(1);
    });
    await early.close();
    expect(unhandled).toEqual([]);
  });

  it("recovers when Redis comes up late and again after a dropped connection", async () => {
    // A TCP proxy stands in for Redis going down and up without touching the server.
    const target = new URL(process.env.REDIS_URL!);
    const sockets = new Set<Socket>();
    const proxy = createServer((incoming) => {
      const outgoing = createConnection(Number(target.port || 6379), target.hostname);
      for (const socket of [incoming, outgoing]) {
        sockets.add(socket);
        socket.on("error", () => undefined);
        socket.on("close", () => {
          incoming.destroy();
          outgoing.destroy();
        });
      }
      incoming.pipe(outgoing).pipe(incoming);
    });
    const listen = async (port: number) => {
      proxy.listen(port, "127.0.0.1");
      await once(proxy, "listening");
      return (proxy.address() as AddressInfo).port;
    };
    const stop = async () => {
      const closed = once(proxy, "close");
      proxy.close();
      for (const socket of sockets) socket.destroy();
      sockets.clear();
      await closed;
    };
    const port = await listen(0);
    await stop();

    const late = createRedisClient(`redis://127.0.0.1:${port}`, silentLogger());
    const unhandled = await collectUnhandled(async () => {
      late.connect().catch(() => undefined);
      const store = createRedisRateLimitStore(late, prefix);
      await store.init?.(options);
      await expect(store.increment("late")).rejects.toThrow();

      await listen(port);
      await vi.waitUntil(() => late.isReady, { timeout: 5000 });
      expect((await store.increment("late")).totalHits).toBe(1);

      await stop();
      await vi.waitUntil(() => !late.isReady, { timeout: 5000 });
      await expect(store.increment("late")).rejects.toThrow();

      await listen(port);
      await vi.waitUntil(() => late.isReady, { timeout: 5000 });
      expect((await store.increment("late")).totalHits).toBe(2);
    });
    late.destroy();
    await stop();
    expect(unhandled).toEqual([]);
  }, 20_000);
});
