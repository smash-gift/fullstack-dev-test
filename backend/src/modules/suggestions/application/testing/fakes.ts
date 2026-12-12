// Test-only fakes for the use case ports (not exported by the module). Each records its calls so
// tests can assert what did NOT happen (no quota on a cache hit, no cache write for a fallback).
import { err, ok, TenantId } from '../../../shared/kernel/index.js';
import type { Clock, IdGenerator, Result } from '../../../shared/kernel/index.js';
import { GiftMessage, Locale, Occasion, Relationship, SuggestionSet } from '../../domain/index.js';
import { unwrap } from '../../domain/testing.js';
import type { FallbackProvider, FallbackRequest } from '../ports/fallback-provider.js';
import type {
  GenerateOptions,
  GeneratedMessages,
  GenerationFailure,
  GenerationRequest,
  MessageGenerator,
  TokenUsage,
} from '../ports/message-generator.js';
import type { GenerationLock, LockHandle } from '../ports/generation-lock.js';
import type { SuggestionCache, SuggestionCacheKey } from '../ports/suggestion-cache.js';
import type {
  SuggestionHistoryEntry,
  SuggestionHistoryRepository,
} from '../ports/suggestion-history-repository.js';
import type { QuotaDecision, UsageQuota } from '../ports/usage-quota.js';
import type {
  DependencyName,
  DependencyOperation,
  UseCaseEvents,
} from '../ports/use-case-events.js';
import type { GenerationFailureReason } from '../ports/message-generator.js';
import type { SuggestMessagesInput } from '../suggest-messages-dto.js';

export const makeSet = (...texts: string[]): SuggestionSet =>
  unwrap(SuggestionSet.create(texts.map((t) => unwrap(GiftMessage.create(t)))));

export const LLM_SET = makeSet('LLM one', 'LLM two', 'LLM three');
export const CACHED_SET = makeSet('Cached one', 'Cached two');
export const FALLBACK_SET = makeSet('Fallback one', 'Fallback two');
export const DEFAULT_SET = makeSet('Default one', 'Default two');

// Lets fire-and-forget work (history) settle before assertions, without timers: setImmediate runs
// after every pending microtask, so rejected saves have already been caught and reported.
export const flushAsync = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

export const makeInput = (overrides: Partial<SuggestMessagesInput> = {}): SuggestMessagesInput => ({
  tenant: {
    id: unwrap(TenantId.create('acme')),
    configVersion: 'cfg-1',
    brandVoice: 'warm and playful',
    tone: 'friendly',
    monthlyQuota: 1000,
  },
  userId: 'user-1',
  occasion: unwrap(Occasion.create({ kind: 'birthday' })),
  relationship: unwrap(Relationship.create({ kind: 'friend' })),
  locale: unwrap(Locale.create('en')),
  regenerate: false,
  ...overrides,
});

export class FakeClock implements Clock {
  constructor(private current = new Date('2026-12-10T12:00:00.000Z')) {}
  now(): Date {
    return this.current;
  }
  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}

export class FakeIdGenerator implements IdGenerator {
  constructor(private readonly id = 'req-1') {}
  next(): string {
    return this.id;
  }
}

// Hands out req-1, req-2...: single-flight tests need distinct ids per concurrent request.
export class SequentialIdGenerator implements IdGenerator {
  private n = 0;
  next(): string {
    this.n += 1;
    return `req-${String(this.n)}`;
  }
}

export class FakeGenerator implements MessageGenerator {
  promptVersion = 'v1';
  readonly calls: GenerationRequest[] = [];
  readonly optionsSeen: GenerateOptions[] = [];
  result: Result<GeneratedMessages, GenerationFailure> = ok({
    messages: LLM_SET,
    usage: { inputTokens: 120, outputTokens: 45 },
  });
  throwWith: Error | undefined;
  // Lets a test simulate model latency by moving the fake clock during the call.
  onCall: (() => void) | undefined;
  // Deferred-promise control (no timers): while set, every call stays pending until `release()`.
  private gate: Promise<void> | undefined;
  private openGate: (() => void) | undefined;

  hold(): void {
    this.gate = new Promise<void>((resolve) => {
      this.openGate = resolve;
    });
  }

  release(): void {
    this.openGate?.();
    this.gate = undefined;
    this.openGate = undefined;
  }

  async generate(
    request: GenerationRequest,
    options: GenerateOptions = {},
  ): Promise<Result<GeneratedMessages, GenerationFailure>> {
    // Same contract as a real adapter: an aborted caller gets 'timeout', no call is recorded.
    if (options.signal?.aborted === true) return err({ reason: 'timeout' });
    this.calls.push(request);
    this.optionsSeen.push(options);
    this.onCall?.();
    if (this.gate !== undefined) await this.gate;
    if (this.throwWith !== undefined) throw this.throwWith;
    return this.result;
  }

  failWith(reason: GenerationFailureReason, usage?: TokenUsage): void {
    this.result = err(usage === undefined ? { reason } : { reason, usage });
  }
}

export class FakeCache implements SuggestionCache {
  readonly store = new Map<string, SuggestionSet>();
  readonly gets: SuggestionCacheKey[] = [];
  readonly sets: { key: SuggestionCacheKey; messages: SuggestionSet }[] = [];
  failGet = false;
  failSet = false;
  // Simulates a Redis that never answers a write: the promise stays pending.
  hangSet = false;
  // Lets a test move the fake clock during a read (cache latency).
  onGet: (() => void) | undefined;

  static keyOf(key: SuggestionCacheKey): string {
    return JSON.stringify(key);
  }

  get(key: SuggestionCacheKey): Promise<SuggestionSet | undefined> {
    this.gets.push(key);
    this.onGet?.();
    if (this.failGet) return Promise.reject(new Error('redis down'));
    return Promise.resolve(this.store.get(FakeCache.keyOf(key)));
  }

  set(key: SuggestionCacheKey, messages: SuggestionSet): Promise<void> {
    this.sets.push({ key, messages });
    if (this.hangSet) return new Promise<void>(() => undefined);
    if (this.failSet) return Promise.reject(new Error('redis down'));
    this.store.set(FakeCache.keyOf(key), messages);
    return Promise.resolve();
  }
}

export class FakeQuota implements UsageQuota {
  calls = 0;
  releases = 0;
  consumed = 0;
  readonly limits: number[] = [];
  decision: QuotaDecision = { allowed: true, ticket: 'ticket-1' };
  fail = false;
  failRelease = false;

  // Units still held after compensation: what the tenant is actually billed for.
  get net(): number {
    return this.consumed - this.releases;
  }

  tryConsume(_tenantId: TenantId, limit: number): Promise<QuotaDecision> {
    this.calls += 1;
    this.limits.push(limit);
    if (this.fail) return Promise.reject(new Error('redis down'));
    if (this.decision.allowed) this.consumed += 1;
    return Promise.resolve(this.decision);
  }

  readonly releasedTickets: string[] = [];

  release(_tenantId: TenantId, ticket: string): Promise<void> {
    this.releases += 1;
    this.releasedTickets.push(ticket);
    if (this.failRelease) return Promise.reject(new Error('redis down'));
    return Promise.resolve();
  }
}

// Single-process stand-in for the Redis lock. `held` makes acquire answer "someone else has it";
// `onAcquire` lets a test change the world at that exact moment (e.g. the winner fills the cache).
export class FakeLock implements GenerationLock {
  readonly acquired: SuggestionCacheKey[] = [];
  readonly ttls: number[] = [];
  readonly released: LockHandle[] = [];
  held = false;
  failAcquire = false;
  failRelease = false;
  onAcquire: (() => void) | undefined;

  acquire(key: SuggestionCacheKey, ttlMs: number): Promise<LockHandle | undefined> {
    this.acquired.push(key);
    this.ttls.push(ttlMs);
    this.onAcquire?.();
    if (this.failAcquire) return Promise.reject(new Error('redis down'));
    if (this.held) return Promise.resolve(undefined);
    return Promise.resolve({ name: 'lock', token: `token-${String(this.acquired.length)}` });
  }

  release(handle: LockHandle): Promise<void> {
    this.released.push(handle);
    if (this.failRelease) return Promise.reject(new Error('redis down'));
    return Promise.resolve();
  }
}

export class FakeHistory implements SuggestionHistoryRepository {
  readonly saved: SuggestionHistoryEntry[] = [];
  fail = false;
  // Simulates a store that never answers (no timeout configured): the promise stays pending.
  hang = false;

  save(entry: SuggestionHistoryEntry): Promise<void> {
    if (this.hang) return new Promise<void>(() => undefined);
    if (this.fail) return Promise.reject(new Error('firestore down'));
    this.saved.push(entry);
    return Promise.resolve();
  }
}

export class FakeFallback implements FallbackProvider {
  readonly calls: FallbackRequest[] = [];
  throwWith: Error | undefined;
  constructor(private readonly set: SuggestionSet = FALLBACK_SET) {}

  fallbackFor(request: FallbackRequest): Promise<SuggestionSet> {
    this.calls.push(request);
    if (this.throwWith !== undefined) return Promise.reject(this.throwWith);
    return Promise.resolve(this.set);
  }
}

export class RecordingEvents implements UseCaseEvents {
  readonly failures: {
    dependency: DependencyName;
    operation: DependencyOperation;
    errorName: string;
  }[] = [];
  readonly fallbacks: GenerationFailureReason[] = [];
  quotaExceededCount = 0;

  dependencyFailed<D extends DependencyName>(
    dependency: D,
    operation: DependencyOperation<D>,
    errorName: string,
  ): void {
    this.failures.push({ dependency, operation, errorName });
  }
  fallbackServed(reason: GenerationFailureReason): void {
    this.fallbacks.push(reason);
  }
  quotaExceeded(): void {
    this.quotaExceededCount += 1;
  }
}
