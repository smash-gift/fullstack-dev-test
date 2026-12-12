import { GiftMessage, SuggestionSet, LOCALES, OCCASION_KINDS } from '../../../domain/index.js';
import type { LocaleCode, OccasionKind } from '../../../domain/index.js';
import { EN_TEMPLATES } from './templates.en.js';
import { ES_TEMPLATES } from './templates.es.js';
import { PT_BR_TEMPLATES } from './templates.pt-BR.js';

export type RawTemplates = Record<LocaleCode, Record<OccasionKind, readonly string[]>>;
export type FallbackCatalog = Record<LocaleCode, Record<OccasionKind, SuggestionSet>>;

export const DEFAULT_TEMPLATES: RawTemplates = {
  en: EN_TEMPLATES,
  'pt-BR': PT_BR_TEMPLATES,
  es: ES_TEMPLATES,
};

// Templates go through the same domain factories as model output, so a fallback can never break
// a rule the happy path respects. Throws (at startup, when the provider is built) instead of
// returning a Result: a bad template is a programming error, and finding it on the first request
// that needs a fallback would be the worst possible moment.
export const buildFallbackCatalog = (raw: RawTemplates): FallbackCatalog => {
  const build = (locale: LocaleCode, kind: OccasionKind): SuggestionSet => {
    const texts = raw[locale][kind];
    const where = `fallback template ${locale}/${kind}`;
    const messages = texts.map((text) => {
      const m = GiftMessage.create(text);
      if (!m.ok) throw new Error(`${where}: ${m.error.message}`);
      return m.value;
    });
    const set = SuggestionSet.create(messages);
    if (!set.ok) throw new Error(`${where}: ${set.error.message}`);
    return set.value;
  };
  const forLocale = (locale: LocaleCode): Record<OccasionKind, SuggestionSet> =>
    Object.fromEntries(OCCASION_KINDS.map((k) => [k, build(locale, k)])) as Record<
      OccasionKind,
      SuggestionSet
    >;
  return Object.fromEntries(LOCALES.map((l) => [l, forLocale(l)])) as FallbackCatalog;
};
