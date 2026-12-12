import type { TenantId } from '../../../shared/kernel/index.js';
import type { Locale, Occasion, Relationship, SuggestionSet } from '../../domain/index.js';
import type { SuggestionSource } from '../suggest-messages-dto.js';

export interface SuggestionHistoryEntry {
  readonly requestId: string;
  readonly tenantId: TenantId;
  readonly userId: string;
  readonly occasion: Occasion;
  readonly relationship: Relationship;
  readonly locale: Locale;
  readonly source: SuggestionSource;
  readonly suggestions: SuggestionSet;
  // 0 for cache and fallback: no model call was billed.
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly latencyMs: number;
  readonly promptVersion: string;
  readonly createdAt: Date;
}

// Privacy: the entry carries the user's free-text "other" labels. Adapters and logs must never
// log the entry (or its occasion/relationship) on success or failure.
//
// Fail-fast contract: the use case does not await the write, but a hanging call still leaks
// memory and connections. Implementations must settle within a short bound (e.g. a Firestore
// write timeout).
export interface SuggestionHistoryRepository {
  save(entry: SuggestionHistoryEntry): Promise<void>;
}
