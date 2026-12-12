import type { LocaleCode, OccasionKind, RelationshipKind } from '../../../domain/index.js';

// The single place that spells out the document id of a tenant fallback template. Both the reader
// (this adapter) and the writer (the seed script) call it, so the two cannot drift apart. Built
// from kinds only: the free-text labels of "other" never take part in a lookup.
// Locale is lower-cased because document ids read better that way ("pt-br"); it stays unambiguous
// since the supported locales differ even when case is ignored.
export const fallbackTemplateId = (
  occasion: OccasionKind,
  relationship: RelationshipKind,
  locale: LocaleCode,
): string => `${occasion}-${relationship}-${locale.toLowerCase()}`;
