// Plain types shared by hooks (data) and components (presentation). They live here, not in api.ts
// or hooks/, because components must not import the data layer (depcruise).
import type { LocaleCode, OccasionKind, RelationshipKind } from './kinds';

export interface KindInput<K extends string> {
  kind: K;
  label?: string;
}

export interface SuggestionsInput {
  occasion: KindInput<OccasionKind>;
  relationship: KindInput<RelationshipKind>;
  locale: LocaleCode;
}

export interface SuggestionsResult {
  requestId: string;
  source: 'llm' | 'cache' | 'fallback';
  suggestions: { id: string; text: string }[];
}

export type CopyStatus = { state: 'idle' } | { state: 'copied' | 'failed'; id: string };
