import type { SuggestionSet } from '../domain/index.js';
import type { SuggestionCacheKey } from './ports/suggestion-cache.js';
import type {
  SuggestMessagesInput,
  SuggestMessagesOutput,
  SuggestionSource,
} from './suggest-messages-dto.js';

// Ids are positional ("1".."n"): the contract only needs a stable handle within one response.
export function toOutput(
  requestId: string,
  tenant: string,
  source: SuggestionSource,
  messages: SuggestionSet,
): SuggestMessagesOutput {
  return {
    requestId,
    tenant,
    source,
    suggestions: messages.items.map((m, i) => ({ id: String(i + 1), text: m.text })),
  };
}

// `label` is omitted (not undefined) for non-"other" kinds so keys stay JSON-stable.
const kindPart = (v: { kind: string; label: string | undefined }) =>
  v.label === undefined ? { kind: v.kind } : { kind: v.kind, label: v.label };

export function toCacheKey(input: SuggestMessagesInput, promptVersion: string): SuggestionCacheKey {
  return {
    tenantId: input.tenant.id.value,
    promptVersion,
    configVersion: input.tenant.configVersion,
    occasion: kindPart(input.occasion),
    relationship: kindPart(input.relationship),
    locale: input.locale.value,
  };
}
