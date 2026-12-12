import type { SuggestionCacheKey } from './suggestion-cache.js';

// Opaque to the use case: it only hands the handle back to `release`. The Redis adapter keeps the
// lock name and the random token of THIS acquisition in it, so a release can never delete a lock
// that someone else acquired after ours expired.
export interface LockHandle {
  readonly name: string;
  readonly token: string;
}

// Cross-replica mutual exclusion for one generation (design #16b). The in-process single-flight map
// only dedups inside one replica; this lock makes N replicas answering the same cold key run ONE
// model call. It is an optimisation, never a correctness guarantee: the TTL can expire under a slow
// holder, and Redis can be down, so the use case must be correct (just wasteful) without it.
//
// The key is the cache key, not a string: the adapter derives the lock name from it (hashed, like
// the cache entry) so user text in "other" labels never reaches Redis key names or logs.
//
// Fail-fast contract (same as the cache and the quota): implementations must settle within a short
// bound; a hang would stall the endpoint instead of failing open.
export interface GenerationLock {
  // A handle when acquired; undefined when someone else holds it (not an error). Rejects when the
  // backing store is unreachable: the use case then proceeds WITHOUT a lock (fail-open).
  // `ttlMs` bounds how long a crashed holder can block others: the lock frees itself.
  acquire(key: SuggestionCacheKey, ttlMs: number): Promise<LockHandle | undefined>;
  // Compare-and-delete: releases only if the handle's token still owns the lock. A stale handle
  // (TTL expired, new holder) is a silent no-op. May reject; the lock then frees itself by TTL.
  release(handle: LockHandle): Promise<void>;
}
