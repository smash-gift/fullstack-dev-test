import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import type { GenerationLock, LockHandle } from '../../../application/ports/generation-lock.js';
import type { SuggestionCacheKey } from '../../../application/ports/suggestion-cache.js';
import { buildSuggestionCacheKey } from './cache-key.js';

// Compare-and-delete in ONE script: GET-then-DEL from the client would let a holder whose TTL
// expired delete the lock a new holder took in between. Returns 1 when it deleted, 0 otherwise.
const RELEASE_SCRIPT = `
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0
`;

// Added by `defineCommand`: ioredis sends EVALSHA and falls back to EVAL on NOSCRIPT.
interface LockCommands {
  lockRelease(name: string, token: string): Promise<number>;
}

// `SET NX PX` with a random token per acquisition (single-instance Redis lock; no Redlock: the
// lock is an optimisation, and a lost or doubled lock only costs a duplicate generation).
// The name reuses the hashed cache key, so user text in "other" labels never reaches Redis.
//
// Timeout caveat: if `commandTimeout` fires on the SET, the lock may still be created although the
// caller saw a rejection (fail-open, it generates without a lock and never releases it). It then
// blocks others until the TTL, who wait at most their poll window and generate anyway.
export class RedisGenerationLock implements GenerationLock {
  private readonly commands: LockCommands;

  constructor(private readonly redis: Redis) {
    redis.defineCommand('lockRelease', { numberOfKeys: 1, lua: RELEASE_SCRIPT });
    this.commands = redis as unknown as LockCommands;
  }

  async acquire(key: SuggestionCacheKey, ttlMs: number): Promise<LockHandle | undefined> {
    const name = `lock:${buildSuggestionCacheKey(key)}`;
    const token = randomUUID();
    const reply = await this.redis.set(name, token, 'PX', ttlMs, 'NX');
    return reply === 'OK' ? { name, token } : undefined;
  }

  async release(handle: LockHandle): Promise<void> {
    await this.commands.lockRelease(handle.name, handle.token);
  }
}
