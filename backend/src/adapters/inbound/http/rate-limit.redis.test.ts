import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { silentLogger } from "../../../../test/helpers/silent-logger.js";
import type { GenerateSuggestions } from "../../../application/generate-suggestions.js";
import { createRedisClient, type RedisClient } from "../../outbound/redis/redis-client.js";
import { createApp } from "./create-app.js";

describe.skipIf(!process.env.REDIS_URL)("rate limit with the Redis store", () => {
  const prefix = `test:rl:${randomUUID()}:`;
  const clientIp = "203.0.113.9";
  let redis: RedisClient;

  beforeAll(async () => {
    redis = createRedisClient(process.env.REDIS_URL!, silentLogger());
    await redis.connect();
  });

  afterAll(async () => {
    await redis.del(`${prefix}${clientIp}`);
    await redis.close();
  });

  it("rejects the 11th call with 429 and Retry-After, keeping the count in Redis", async () => {
    const { createRedisRateLimitStore } =
      await import("../../outbound/redis/redis-rate-limit-store.js");
    const generateSuggestions = vi.fn<GenerateSuggestions>(async () => ({
      result: { source: "llm", suggestions: ["Happy birthday to you!", "Have a wonderful day."] },
      cache: "MISS",
    }));
    const logger = silentLogger();
    const app = createApp({
      logger,
      checkRedis: async () => true,
      generateSuggestions,
      rateLimit: { limitPerMinute: 10, store: createRedisRateLimitStore(redis, prefix) },
    });
    const post = () =>
      request(app)
        .post("/suggestions")
        .set("X-Forwarded-For", clientIp)
        .send({ occasion: "Birthday", relationship: "Friend" });

    for (let i = 0; i < 10; i += 1) {
      expect((await post()).status).toBe(200);
    }
    const res = await post();

    expect(res.status).toBe(429);
    expect(Number(res.headers["retry-after"])).toBeGreaterThan(0);
    expect(generateSuggestions).toHaveBeenCalledTimes(10);
    expect(await redis.get(`${prefix}${clientIp}`)).toBe("11");
    expect(logger.records).toEqual([]);
  });
});
