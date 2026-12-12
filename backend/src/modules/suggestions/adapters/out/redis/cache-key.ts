import { createHash } from 'node:crypto';
import type { SuggestionCacheKey } from '../../../application/ports/suggestion-cache.js';

type LabelledKind = SuggestionCacheKey['occasion'];

// Entry lifetime (design #12): long enough to absorb repeated identical requests, short enough
// that a tenant config change not covered by configVersion stops being served within the hour.
export const SUGGESTION_CACHE_TTL_SECONDS = 3600;

// Canonical form of every key field. `satisfies Record<keyof ...>` turns a field added to
// SuggestionCacheKey into a compile error here, so no field can silently stay out of the key
// (that would serve one tenant's or locale's text to another). An array (not a joined string)
// cannot collide on delimiters, and the literal order is fixed, so the output is stable.
function canonical(key: SuggestionCacheKey): string {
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
  return JSON.stringify(Object.values(fields));
}

/**
 * `sugg:{tenantId}:{promptVersion}:{configVersion}:{sha256}`. Tenant and versions stay readable
 * for operations (flush one tenant, one prompt version); everything else, including the free-text
 * "other" labels, only enters through the hash so user text never appears in Redis key names,
 * MONITOR output or logs.
 */
export function buildSuggestionCacheKey(key: SuggestionCacheKey): string {
  const hash = createHash('sha256').update(canonical(key)).digest('hex');
  return `sugg:${key.tenantId}:${key.promptVersion}:${key.configVersion}:${hash}`;
}
