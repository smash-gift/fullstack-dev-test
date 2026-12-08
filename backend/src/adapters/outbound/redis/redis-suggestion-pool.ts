import type { SuggestionPool } from "../../../application/ports/suggestion-pool.js";
import type { RedisClient } from "./redis-client.js";

/** Message pool as a Redis Set (SPEC §9). Errors propagate: the caller treats them as a miss. */
export function createRedisSuggestionPool(client: RedisClient): SuggestionPool {
  return {
    size: async (key) => client.sCard(key),
    // A positive count makes SRANDMEMBER return distinct members.
    sample: async (key, count) => client.sRandMemberCount(key, count),
    async add(key, messages, ttlSeconds) {
      if (messages.length === 0) return;
      // NX sets the TTL only while the key has none, i.e. on creation (needs Redis 7).
      await client.multi().sAdd(key, messages).expire(key, ttlSeconds, "NX").exec();
    },
  };
}
