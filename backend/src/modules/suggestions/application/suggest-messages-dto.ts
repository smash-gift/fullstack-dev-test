import type { Locale, Occasion, Relationship } from '../domain/index.js';
import type { TenantSnapshot } from './tenant-snapshot.js';

export type SuggestionSource = 'llm' | 'cache' | 'fallback';

export interface SuggestMessagesInput {
  readonly tenant: TenantSnapshot;
  readonly userId: string;
  readonly occasion: Occasion;
  readonly relationship: Relationship;
  readonly locale: Locale;
  // true skips the cache read (the user asked for different options) and overwrites the entry.
  readonly regenerate: boolean;
}

// Shape of the API contract response; the HTTP adapter serialises it as is.
export interface SuggestMessagesOutput {
  readonly requestId: string;
  readonly tenant: string;
  readonly source: SuggestionSource;
  readonly suggestions: readonly { readonly id: string; readonly text: string }[];
}

export interface QuotaExceeded {
  readonly code: 'QUOTA_EXCEEDED';
  readonly retryAfterSeconds: number;
}
