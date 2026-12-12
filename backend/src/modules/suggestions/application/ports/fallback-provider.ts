import type { TenantId } from '../../../shared/kernel/index.js';
import type { Locale, Occasion, Relationship, SuggestionSet } from '../../domain/index.js';

export interface FallbackRequest {
  readonly tenantId: TenantId;
  readonly occasion: Occasion;
  readonly relationship: Relationship;
  readonly locale: Locale;
}

// Source of the safe messages served when the model cannot answer (timeout, 429, SAFETY, invalid
// JSON, open breaker, no API key). It is the last line of defence, so the contract is strict:
// for any valid request an implementation MUST resolve with a valid SuggestionSet and MUST NOT
// reject (the use case still guards against a violation with a code-default provider). An adapter that does I/O (tenant templates in Firestore) has to catch its own failures
// and fall back to the code defaults. Async only because that adapter is I/O.
export interface FallbackProvider {
  fallbackFor(request: FallbackRequest): Promise<SuggestionSet>;
}
