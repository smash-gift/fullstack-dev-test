import { describe, expect, it } from 'vitest';
import { LOCALES, MAX_MESSAGE_LENGTH, OCCASION_KINDS } from '../../../domain/index.js';
import type { OccasionKind } from '../../../domain/index.js';
import { buildFallbackCatalog, DEFAULT_TEMPLATES } from './fallback-catalog.js';

// Fallback texts stay well under the domain cap (240) so they fit a suggestion card without
// truncation; the cap itself is already enforced by GiftMessage.
const MAX_FALLBACK_LENGTH = 140;

const valid = (): Record<OccasionKind, readonly string[]> =>
  Object.fromEntries(
    OCCASION_KINDS.map((k) => [k, [`${k} one`, `${k} two`, `${k} three`]]),
  ) as unknown as Record<OccasionKind, readonly string[]>;

describe('buildFallbackCatalog', () => {
  it('builds a valid set for every occasion of every locale from the shipped templates', () => {
    const catalog = buildFallbackCatalog(DEFAULT_TEMPLATES);
    for (const locale of LOCALES) {
      for (const kind of OCCASION_KINDS) {
        const set = catalog[locale][kind];
        expect(set.size).toBeGreaterThanOrEqual(2);
        expect(set.size).toBeLessThanOrEqual(3);
      }
    }
  });

  it('fails fast, naming locale and occasion, when a template is not a valid GiftMessage', () => {
    const bad = valid();
    bad.birthday = ['fine', 'line\nbreak', 'ok'];
    expect(() => buildFallbackCatalog({ en: bad, 'pt-BR': valid(), es: valid() })).toThrow(
      /en.*birthday/,
    );
  });

  it('fails fast when a set has too few or duplicate messages', () => {
    const few = valid();
    few.wedding = ['only one'];
    expect(() => buildFallbackCatalog({ en: valid(), 'pt-BR': few, es: valid() })).toThrow(
      /pt-BR.*wedding/,
    );
    const dup = valid();
    dup['get-well'] = ['Same', 'same', 'other'];
    expect(() => buildFallbackCatalog({ en: valid(), 'pt-BR': valid(), es: dup })).toThrow(
      /es.*get-well/,
    );
  });

  it('keeps the card-friendly limit within the domain cap', () => {
    expect(MAX_FALLBACK_LENGTH).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
  });

  it('keeps every shipped template short (counted in code points)', () => {
    for (const locale of LOCALES) {
      for (const kind of OCCASION_KINDS) {
        for (const text of DEFAULT_TEMPLATES[locale][kind]) {
          expect(Array.from(text).length).toBeLessThanOrEqual(MAX_FALLBACK_LENGTH);
        }
      }
    }
  });
});
