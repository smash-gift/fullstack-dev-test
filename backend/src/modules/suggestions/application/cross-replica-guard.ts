import type { Clock } from '../../shared/kernel/index.js';
import type { SuggestionSet } from '../domain/index.js';
import type { GenerationLock, LockHandle } from './ports/generation-lock.js';
import type { SuggestionCache, SuggestionCacheKey } from './ports/suggestion-cache.js';
import type {
  DependencyName,
  DependencyOperation,
  UseCaseEvents,
} from './ports/use-case-events.js';

export interface LockTuning {
  // Lock TTL (design #16b) = the 10 s request deadline (#21). A holder that outlives it has
  // already blown the deadline; its late release is harmless because release compares the token.
  readonly ttlMs: number;
  // Losers re-check the cache (and try to take the lock over) this often, for at most `maxWaitMs`.
  readonly pollIntervalMs: number;
  readonly maxWaitMs: number;
  // End-to-end budget of one request and the least a model call needs to be worth starting.
  // Worst case of a loser: maxWaitMs + (budget left, enforced as the model's abort signal), so the
  // request stays inside `requestBudgetMs`; with less than `minGenerationMs` left it is answered
  // with the fallback instead.
  readonly requestBudgetMs: number;
  readonly minGenerationMs: number;
  readonly sleep: (ms: number) => Promise<void>;
}

export const DEFAULT_LOCK_TUNING: LockTuning = {
  ttlMs: 10_000,
  pollIntervalMs: 200,
  maxWaitMs: 2_000,
  requestBudgetMs: 10_000,
  minGenerationMs: 6_000,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

// What the caller must do next. `budgetMs` is the time left for the model, present only after a
// wait (a request that did not wait keeps the model's own deadline).
export type GuardEntry =
  // A cache entry exists (found before or while waiting): serve it, no quota, no tokens.
  | { readonly kind: 'filled'; readonly messages: SuggestionSet }
  // This request holds the lock: do the miss path (re-reading the cache first), then `leave`.
  | { readonly kind: 'lead'; readonly handle: LockHandle; readonly budgetMs: number | undefined }
  // No lock (Redis trouble) or the wait ran out: do the miss path WITHOUT re-reading the cache,
  // which this guard just read (one read, one failure metric).
  | { readonly kind: 'unguarded'; readonly budgetMs: number | undefined }
  // The wait used up the budget: answer with the fallback, do not call the model.
  | { readonly kind: 'out-of-budget' };

// Cross-replica deduplication of one generation (design #16b), kept apart from the use case.
// Order: cache read, then lock, so a hit needs no lock and a loser never consumes quota. The cache
// write of the holder is issued BEFORE its release on the same ioredis connection (cache and lock
// MUST share one client, see task 6.6), so Redis applies them in order and the next holder's
// re-read sees the entry. A loser keeps trying to take the lock over: when the holder ended
// without a cache write (fallback, quota denial, crash) the loser leads at once instead of idling.
// Accepted cost: a generation slower than the wait may be repeated by a waiting replica.
export class CrossReplicaGuard {
  private readonly tuning: LockTuning;

  constructor(
    private readonly lock: GenerationLock,
    private readonly cache: SuggestionCache,
    private readonly events: UseCaseEvents,
    private readonly clock: Clock,
    tuning: Partial<LockTuning> = {},
  ) {
    this.tuning = { ...DEFAULT_LOCK_TUNING, ...tuning };
  }

  async enter(key: SuggestionCacheKey): Promise<GuardEntry> {
    const startedAt = this.clock.now().getTime();
    const first = await this.read(key);
    if (first.kind === 'hit') return { kind: 'filled', messages: first.messages };
    // A failed first read is reported by `read`; it is treated as a miss and the guard goes on.

    const polls = Math.ceil(this.tuning.maxWaitMs / this.tuning.pollIntervalMs);
    for (let polled = 0; ; polled += 1) {
      const handle = await this.acquire(key);
      const budgetMs = polled === 0 ? undefined : this.remaining(startedAt);
      if (handle === 'unavailable') return { kind: 'unguarded', budgetMs };
      if (handle !== 'busy') {
        if (budgetMs !== undefined && budgetMs < this.tuning.minGenerationMs) {
          await this.leave(handle);
          return { kind: 'out-of-budget' };
        }
        return { kind: 'lead', handle, budgetMs };
      }
      if (polled >= polls) {
        return budgetMs !== undefined && budgetMs < this.tuning.minGenerationMs
          ? { kind: 'out-of-budget' }
          : { kind: 'unguarded', budgetMs };
      }
      await this.tuning.sleep(this.tuning.pollIntervalMs);
      const seen = await this.read(key);
      if (seen.kind === 'hit') return { kind: 'filled', messages: seen.messages };
      // With the cache down there is nothing to wait for.
      if (seen.kind === 'failed') return { kind: 'unguarded', budgetMs: this.remaining(startedAt) };
    }
  }

  async leave(handle: LockHandle): Promise<void> {
    try {
      await this.lock.release(handle);
    } catch (error) {
      // The TTL frees the lock.
      this.failed('lock', 'release', error);
    }
  }

  private remaining(startedAt: number): number {
    return this.tuning.requestBudgetMs - (this.clock.now().getTime() - startedAt);
  }

  private async acquire(key: SuggestionCacheKey): Promise<LockHandle | 'busy' | 'unavailable'> {
    try {
      return (await this.lock.acquire(key, this.tuning.ttlMs)) ?? 'busy';
    } catch (error) {
      this.failed('lock', 'acquire', error);
      return 'unavailable'; // fail-open: no lock, generate
    }
  }

  private async read(
    key: SuggestionCacheKey,
  ): Promise<{ kind: 'hit'; messages: SuggestionSet } | { kind: 'miss' } | { kind: 'failed' }> {
    try {
      const messages = await this.cache.get(key);
      return messages === undefined ? { kind: 'miss' } : { kind: 'hit', messages };
    } catch (error) {
      this.failed('cache', 'get', error);
      return { kind: 'failed' };
    }
  }

  private failed<D extends DependencyName>(
    dep: D,
    op: DependencyOperation<D>,
    error: unknown,
  ): void {
    this.events.dependencyFailed(dep, op, error instanceof Error ? error.name : 'unknown');
  }
}
