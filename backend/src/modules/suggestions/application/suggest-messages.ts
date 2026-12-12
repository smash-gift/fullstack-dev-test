import { err, ok } from '../../shared/kernel/index.js';
import type { Clock, IdGenerator, Result } from '../../shared/kernel/index.js';
import type { SuggestionSet } from '../domain/index.js';
import type { FallbackProvider } from './ports/fallback-provider.js';
import { CrossReplicaGuard } from './cross-replica-guard.js';
import type { LockTuning } from './cross-replica-guard.js';
import type { GenerationLock } from './ports/generation-lock.js';
import type {
  GeneratedMessages,
  GenerationFailure,
  GenerationFailureReason,
  MessageGenerator,
} from './ports/message-generator.js';
import type { SuggestionCache, SuggestionCacheKey } from './ports/suggestion-cache.js';
import type { SuggestionHistoryRepository } from './ports/suggestion-history-repository.js';
import type {
  DependencyName,
  DependencyOperation,
  UseCaseEvents,
} from './ports/use-case-events.js';
import type { QuotaTicket, UsageQuota } from './ports/usage-quota.js';
import type {
  QuotaExceeded,
  SuggestMessagesInput,
  SuggestMessagesOutput,
  SuggestionSource,
} from './suggest-messages-dto.js';
import { toCacheKey, toOutput } from './suggest-messages-mapper.js';

export interface SuggestMessagesDeps {
  readonly generator: MessageGenerator;
  readonly cache: SuggestionCache;
  readonly history: SuggestionHistoryRepository;
  readonly quota: UsageQuota;
  readonly fallback: FallbackProvider;
  // Code-default provider, used only if `fallback` rejects. The port says it must not, but this
  // use case is the last line of defence: a bug or outage in a tenant-template adapter must not
  // turn "model down" into "no suggestions".
  readonly defaultFallback: FallbackProvider;
  readonly events: UseCaseEvents;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  // Cross-replica lock (design #16b). Optional: without it the use case is exactly the per-replica
  // single-flight, which is also what runs when Redis is down.
  readonly lock?: GenerationLock;
  readonly lockTuning?: Partial<LockTuning>;
}

interface Served {
  readonly source: SuggestionSource;
  readonly messages: SuggestionSet;
  readonly inputTokens: number;
  readonly outputTokens: number;
  // Only on source 'fallback': followers re-emit the event with the leader's reason.
  readonly fallbackReason?: GenerationFailureReason;
}

const cacheServed = (messages: SuggestionSet): Served => ({
  source: 'cache',
  messages,
  inputTokens: 0,
  outputTokens: 0,
});

interface ServeOptions {
  // The cache was just read by the guard: skip the re-read (one read, one failure metric).
  readonly cacheChecked?: boolean;
  readonly budgetMs?: number | undefined;
}

type LabelledKind = SuggestionCacheKey['occasion'];

// Every field of the key must take part in the flight id, or two different requests would merge
// into one generation. `satisfies Record<keyof ...>` makes that a compile error: adding a field to
// SuggestionCacheKey fails typecheck here until it is listed. JSON.stringify of an array (not a
// joined string) cannot collide on delimiters. Holds user text ("other" labels): only a map key,
// never logged.
function toFlightId(key: SuggestionCacheKey): string {
  const labelled = (k: LabelledKind) =>
    ({ kind: k.kind, label: k.label ?? null }) satisfies Record<keyof LabelledKind, unknown>;
  const fields = {
    tenantId: key.tenantId,
    promptVersion: key.promptVersion,
    configVersion: key.configVersion,
    occasion: labelled(key.occasion),
    relationship: labelled(key.relationship),
    locale: key.locale,
  } satisfies Record<keyof SuggestionCacheKey, unknown>;
  // Object literal order is fixed here, so the output order is stable.
  return JSON.stringify(Object.values(fields));
}

// Order: cache -> quota -> model -> fallback. Redis (cache, quota) and Firestore (history) are
// optional accelerators/bookkeeping, so their failures never block an answer: the user always gets
// suggestions, at worst the code-default fallback.
export class SuggestMessages {
  // One map per use case instance, i.e. per replica (stateless service, design #16a). Entries live
  // only while their flight is pending, so size is bounded by concurrent distinct keys.
  private readonly flights = new Map<string, Promise<Result<Served, QuotaExceeded>>>();

  private readonly guard: CrossReplicaGuard | undefined;

  constructor(private readonly deps: SuggestMessagesDeps) {
    this.guard =
      deps.lock === undefined
        ? undefined
        : new CrossReplicaGuard(deps.lock, deps.cache, deps.events, deps.clock, deps.lockTuning);
  }

  async execute(
    input: SuggestMessagesInput,
  ): Promise<Result<SuggestMessagesOutput, QuotaExceeded>> {
    const { clock, ids, history, generator } = this.deps;
    const startedAt = clock.now();
    const requestId = ids.next();
    const key = toCacheKey(input, generator.promptVersion);

    // regenerate is an explicit request for new text: it must not share (or feed) another
    // request's generation, so it skips single-flight entirely.
    const outcome = input.regenerate
      ? await this.serve(input, key)
      : await this.singleFlight(input, key);
    if (!outcome.ok) return outcome;
    const served = outcome.value;

    // Wall-clock latency (not monotonic): accepted for now, see the Clock port.
    const endedAt = clock.now();
    // Fire-and-forget: history is bookkeeping and must not add a Firestore round trip (or a hang)
    // to the response. Trade-off: a write still in flight can be lost on shutdown; graceful
    // shutdown (task 6.5) drains in-flight requests. `record` never rejects.
    void this.record(() =>
      history.save({
        requestId,
        tenantId: input.tenant.id,
        userId: input.userId,
        occasion: input.occasion,
        relationship: input.relationship,
        locale: input.locale,
        source: served.source,
        suggestions: served.messages,
        inputTokens: served.inputTokens,
        outputTokens: served.outputTokens,
        latencyMs: endedAt.getTime() - startedAt.getTime(),
        promptVersion: generator.promptVersion,
        createdAt: endedAt,
      }),
    );
    return ok(toOutput(requestId, input.tenant.id.value, served.source, served.messages));
  }

  // Cache lookup, quota, generation/fallback and cache write: the whole path a request takes.
  private async serve(
    input: SuggestMessagesInput,
    key: SuggestionCacheKey,
    options: ServeOptions = {},
  ): Promise<Result<Served, QuotaExceeded>> {
    if (!input.regenerate && options.cacheChecked !== true) {
      const cached = await this.readCache(key);
      if (cached !== undefined) {
        return ok(cacheServed(cached));
      }
    }
    const quota = await this.consumeQuota(input);
    if (!quota.ok) return quota;
    return ok(await this.generateOrFallback(input, key, quota.value.ticket, options.budgetMs));
  }

  // Single-flight (design #16a): the first request for a key leads and runs `serve`; identical
  // requests that arrive while it is in flight await its result instead of each paying for a model
  // call. The join happens synchronously (no await before the map lookup), so a burst cannot
  // slip past the check. A `regenerate` running at the same time on the same key is outside the
  // flight and writes the cache last-writer-wins; accepted (#16a). The map only dedups inside one
  // process, so the leader's work runs under the cross-replica lock (`serveLocked`). A quota denial
  // of the leader is still shared with its followers: the lock sits inside the flight.
  private async singleFlight(
    input: SuggestMessagesInput,
    key: SuggestionCacheKey,
  ): Promise<Result<Served, QuotaExceeded>> {
    const flightId = toFlightId(key);
    const inFlight = this.flights.get(flightId);
    if (inFlight !== undefined) return this.follow(input, key, inFlight);

    const flight = this.serveLocked(input, key);
    this.flights.set(flightId, flight);
    try {
      return await flight;
    } finally {
      // Always removed, even on rejection, so the map cannot grow or wedge a key. The identity
      // check is defensive: only the leader deletes and nothing replaces an entry while pending,
      // but it guarantees we never drop a newer flight's entry.
      if (this.flights.get(flightId) === flight) this.flights.delete(flightId);
    }
  }

  // Leader path under the cross-replica lock (design #16b); the protocol lives in
  // CrossReplicaGuard. Any lock trouble (Redis down, wait timed out) degrades to the plain miss
  // path: correct, just not deduplicated across replicas.
  private async serveLocked(
    input: SuggestMessagesInput,
    key: SuggestionCacheKey,
  ): Promise<Result<Served, QuotaExceeded>> {
    if (this.guard === undefined) return this.serve(input, key);
    const entry = await this.guard.enter(key);
    switch (entry.kind) {
      case 'filled':
        return ok(cacheServed(entry.messages));
      case 'out-of-budget': {
        // The wait ate the request budget: no model call, no quota, and not cached.
        this.deps.events.fallbackServed('timeout');
        return ok({
          source: 'fallback',
          messages: await this.fallbackMessages(input),
          fallbackReason: 'timeout',
          inputTokens: 0,
          outputTokens: 0,
        });
      }
      case 'unguarded':
        return this.serve(input, key, { cacheChecked: true, budgetMs: entry.budgetMs });
      case 'lead':
        try {
          return await this.serve(input, key, { budgetMs: entry.budgetMs });
        } finally {
          await this.guard.leave(entry.handle);
        }
    }
  }

  private async follow(
    input: SuggestMessagesInput,
    key: SuggestionCacheKey,
    flight: Promise<Result<Served, QuotaExceeded>>,
  ): Promise<Result<Served, QuotaExceeded>> {
    let led: Result<Served, QuotaExceeded>;
    try {
      led = await flight;
    } catch {
      // The leader blew up (not expected: `serve` only rejects if even the code-default fallback
      // does). Do not inherit its crash: run our own path, which fails or succeeds on its own.
      // A burst of followers therefore becomes independent `serve` calls and loses dedup. That is
      // accepted on purpose: it only happens when even the code-default fallback throws, a bug
      // state where serving each request on its own beats sharing one crash.
      return this.serve(input, key);
    }
    // Events are counted per response served (not per flight), so followers emit the same event
    // the leader did. Same tenant and instant, so a leader denied by the quota means the quota
    // really is exhausted: followers share the 429 rather than each re-asking Redis.
    if (!led.ok) {
      this.deps.events.quotaExceeded();
      return led;
    }
    if (led.value.source === 'fallback' && led.value.fallbackReason !== undefined) {
      this.deps.events.fallbackServed(led.value.fallbackReason);
    }
    // Followers consumed no quota and no tokens. Cache or model output is "cache" for them, the
    // same way a later request would have seen it; fallback stays "fallback" (it is never cached).
    return ok({
      source: led.value.source === 'fallback' ? 'fallback' : 'cache',
      messages: led.value.messages,
      inputTokens: 0,
      outputTokens: 0,
      ...(led.value.fallbackReason !== undefined && { fallbackReason: led.value.fallbackReason }),
    });
  }

  private async readCache(key: SuggestionCacheKey): Promise<SuggestionSet | undefined> {
    try {
      return await this.deps.cache.get(key);
    } catch (error) {
      this.dependencyFailed('cache', 'get', error);
      return undefined; // treated as a miss
    }
  }

  // Fail-open: a Redis outage must not turn into "no suggestions for anyone".
  private async consumeQuota(
    input: SuggestMessagesInput,
  ): Promise<Result<{ readonly ticket: QuotaTicket | undefined }, QuotaExceeded>> {
    try {
      const decision = await this.deps.quota.tryConsume(input.tenant.id, input.tenant.monthlyQuota);
      if (!decision.allowed) {
        this.deps.events.quotaExceeded();
        return err({ code: 'QUOTA_EXCEEDED', retryAfterSeconds: decision.retryAfterSeconds });
      }
      return ok({ ticket: decision.ticket });
    } catch (error) {
      this.dependencyFailed('quota', 'consume', error);
      // Nothing was consumed, so a later fallback must not release a unit it never took.
      return ok({ ticket: undefined });
    }
  }

  private async generateOrFallback(
    input: SuggestMessagesInput,
    key: SuggestionCacheKey,
    quotaTicket: QuotaTicket | undefined,
    budgetMs?: number,
  ): Promise<Served> {
    const { generator, events } = this.deps;
    let outcome: Result<GeneratedMessages, GenerationFailure>;
    try {
      outcome = await generator.generate(
        {
          tenant: input.tenant,
          occasion: input.occasion,
          relationship: input.relationship,
          locale: input.locale,
        },
        // After waiting on the lock, the model only gets what is left of the request budget; an
        // aborted call ends as 'timeout', i.e. the normal fallback path.
        budgetMs === undefined ? {} : { signal: AbortSignal.timeout(budgetMs) },
      );
    } catch {
      // The error is dropped: SDK errors can echo the prompt, which holds user text.
      outcome = err({ reason: 'unexpected' });
    }

    if (outcome.ok) {
      const { messages, usage } = outcome.value;
      // Fire-and-forget like history: the answer is already in hand, and a Redis that hangs must
      // not add its timeout to the response. On regenerate this overwrites the previous entry.
      // `writeCache` never rejects.
      void this.writeCache(key, messages);
      return {
        source: 'llm',
        messages,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
      };
    }

    const { reason, usage } = outcome.error;
    events.fallbackServed(reason);
    // Design #12: the quota counts only real LLM calls, so give the unit back on every fallback.
    if (quotaTicket !== undefined) await this.releaseQuota(input, quotaTicket);
    // Never cached: a transient failure must not freeze generic text for the whole cache TTL.
    const messages = await this.fallbackMessages(input);
    return {
      source: 'fallback',
      messages,
      fallbackReason: reason,
      // The provider may have billed tokens before failing; keep them for cost accounting.
      inputTokens: usage?.inputTokens ?? 0,
      outputTokens: usage?.outputTokens ?? 0,
    };
  }

  private async writeCache(key: SuggestionCacheKey, messages: SuggestionSet): Promise<void> {
    try {
      await this.deps.cache.set(key, messages);
    } catch (error) {
      this.dependencyFailed('cache', 'set', error);
    }
  }

  private async releaseQuota(input: SuggestMessagesInput, ticket: QuotaTicket): Promise<void> {
    try {
      await this.deps.quota.release(input.tenant.id, ticket);
    } catch (error) {
      this.dependencyFailed('quota', 'release', error);
    }
  }

  private async fallbackMessages(input: SuggestMessagesInput): Promise<SuggestionSet> {
    const request = {
      tenantId: input.tenant.id,
      occasion: input.occasion,
      relationship: input.relationship,
      locale: input.locale,
    };
    try {
      return await this.deps.fallback.fallbackFor(request);
    } catch (error) {
      this.dependencyFailed('fallback', 'get', error);
      // If the defaults also reject, the catalog and the domain have drifted: a real bug that
      // should surface as an error rather than be masked.
      return this.deps.defaultFallback.fallbackFor(request);
    }
  }

  private async record(save: () => Promise<void>): Promise<void> {
    try {
      await save();
    } catch (error) {
      this.dependencyFailed('history', 'save', error);
    }
  }

  private dependencyFailed<D extends DependencyName>(
    dep: D,
    op: DependencyOperation<D>,
    error: unknown,
  ): void {
    this.deps.events.dependencyFailed(dep, op, error instanceof Error ? error.name : 'unknown');
  }
}
