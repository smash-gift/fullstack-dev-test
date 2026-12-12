import type { SuggestionSet } from '../../domain/index.js';

// Plain data on purpose: the Redis adapter owns hashing/serialisation. Every field changes the
// answer, so every field is part of the key: another tenant, config version, prompt version,
// locale, or even another "other" label must never be served someone else's entry. The label is
// user text: adapters must hash it and never log the key.
export interface SuggestionCacheKey {
  readonly tenantId: string;
  readonly promptVersion: string;
  readonly configVersion: string;
  readonly occasion: { readonly kind: string; readonly label?: string };
  readonly relationship: { readonly kind: string; readonly label?: string };
  readonly locale: string;
}

// Implementations may reject (Redis down); the use case treats that as a miss / ignored write.
//
// Fail-fast contract: fail-open only works if a failure is reported quickly. A call that hangs
// is not a failure, it is an outage of the whole endpoint. Implementations must settle within a
// short bound (e.g. ioredis `commandTimeout` and `enableOfflineQueue: false`).
//
// The Redis adapter rehydrates entries through the GiftMessage/SuggestionSet factories and
// returns undefined (a miss) for corrupt or old-schema entries instead of throwing, so a
// deploy that changes the schema degrades to regeneration, not to errors.
export interface SuggestionCache {
  get(key: SuggestionCacheKey): Promise<SuggestionSet | undefined>;
  set(key: SuggestionCacheKey, messages: SuggestionSet): Promise<void>;
}
