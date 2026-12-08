import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { silentLogger } from "../../../../test/helpers/silent-logger.js";
import { createRedisClient, type RedisClient } from "./redis-client.js";
import { createRedisSuggestionPool } from "./redis-suggestion-pool.js";

describe("createRedisSuggestionPool without a connection", () => {
  it("rejects fast so the caller can treat it as a miss", async () => {
    const pool = createRedisSuggestionPool(
      createRedisClient("redis://localhost:1", silentLogger()),
    );
    await expect(pool.size("k")).rejects.toThrow();
    await expect(pool.sample("k", 3)).rejects.toThrow();
    await expect(pool.add("k", ["a"], 10)).rejects.toThrow();
  });
});

describe.skipIf(!process.env.REDIS_URL)("createRedisSuggestionPool (Redis)", () => {
  const prefix = `test:pool:${randomUUID()}:`;
  const keys: string[] = [];
  const newKey = () => {
    const key = `${prefix}${keys.length}`;
    keys.push(key);
    return key;
  };
  let client: RedisClient;

  beforeAll(async () => {
    client = createRedisClient(process.env.REDIS_URL!, silentLogger());
    await client.connect();
  });

  afterAll(async () => {
    if (keys.length > 0) await client.del(keys);
    await client.close();
  });

  it("is empty for an unknown key", async () => {
    const pool = createRedisSuggestionPool(client);
    const key = newKey();
    expect(await pool.size(key)).toBe(0);
    expect(await pool.sample(key, 3)).toEqual([]);
  });

  it("grows to 9 distinct members and ignores duplicates", async () => {
    const pool = createRedisSuggestionPool(client);
    const key = newKey();
    await pool.add(key, ["a", "b", "c"], 60);
    await pool.add(key, ["c", "d", "e"], 60);
    expect(await pool.size(key)).toBe(5);
    await pool.add(key, ["f", "g", "h", "i"], 60);
    expect(await pool.size(key)).toBe(9);
  });

  it("samples distinct random members, up to what exists", async () => {
    const pool = createRedisSuggestionPool(client);
    const key = newKey();
    const members = ["a", "b", "c", "d", "e", "f", "g", "h", "i"];
    await pool.add(key, members, 60);
    const picked = await pool.sample(key, 3);
    expect(new Set(picked).size).toBe(3);
    expect(members).toEqual(expect.arrayContaining(picked));
    expect((await pool.sample(key, 20)).sort()).toEqual(members);
  });

  it("sets the TTL on creation and never renews it", async () => {
    const pool = createRedisSuggestionPool(client);
    const key = newKey();
    await pool.add(key, ["a"], 100);
    expect(await client.ttl(key)).toBeGreaterThan(90);
    await pool.add(key, ["b"], 5000);
    expect(await client.ttl(key)).toBeLessThanOrEqual(100);
  });

  it("does not create a key when there is nothing to add", async () => {
    const pool = createRedisSuggestionPool(client);
    const key = newKey();
    await pool.add(key, [], 60);
    expect(await client.exists(key)).toBe(0);
  });
});
