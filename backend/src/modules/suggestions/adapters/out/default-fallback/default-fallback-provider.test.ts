import { describe, expect, it } from 'vitest';
import { TenantId } from '../../../../shared/kernel/index.js';
import {
  Locale,
  LOCALES,
  Occasion,
  OCCASION_KINDS,
  Relationship,
  RELATIONSHIP_KINDS,
} from '../../../domain/index.js';
import { SENTINEL, unwrap } from '../../../domain/testing.js';
import { DefaultFallbackProvider } from './default-fallback-provider.js';
import { buildFallbackCatalog, DEFAULT_TEMPLATES } from './fallback-catalog.js';
import type { FallbackRequest } from '../../../application/ports/fallback-provider.js';

const tenantId = unwrap(TenantId.create('acme'));
const provider = new DefaultFallbackProvider();
// Independent view of the expected data: the provider must return exactly this entry.
const catalog = buildFallbackCatalog(DEFAULT_TEMPLATES);

const kindInput = (kind: string): unknown =>
  kind === 'other' ? { kind, label: `${SENTINEL} my boss's dog` } : { kind };

const request = (occasion: string, relationship: string, locale: string) => ({
  tenantId,
  occasion: unwrap(Occasion.create(kindInput(occasion))),
  relationship: unwrap(Relationship.create(kindInput(relationship))),
  locale: unwrap(Locale.create(locale)),
});

describe('DefaultFallbackProvider', () => {
  it('answers every occasion x relationship x locale with a valid set of 2-3 messages', async () => {
    let combinations = 0;
    for (const locale of LOCALES) {
      for (const occasion of OCCASION_KINDS) {
        for (const relationship of RELATIONSHIP_KINDS) {
          const set = await provider.fallbackFor(request(occasion, relationship, locale));
          expect(set.size).toBeGreaterThanOrEqual(2);
          expect(set.size).toBeLessThanOrEqual(3);
          // Exact entry for this locale x occasion: catches crossed lookups, not just valid sizes.
          expect(set.equals(catalog[locale][occasion])).toBe(true);
          combinations += 1;
        }
      }
    }
    // Hard-coded on purpose (10 occasions x 12 relationships x 3 locales): deriving it from the
    // kind lists would pass vacuously if one of them were accidentally emptied.
    expect(combinations).toBe(10 * 12 * 3);
  });

  it('never echoes the free-text label of an "other" occasion or relationship', async () => {
    for (const locale of LOCALES) {
      const set = await provider.fallbackFor(request('other', 'other', locale));
      for (const m of set.items) {
        expect(m.text).not.toContain(SENTINEL);
        expect(m.text).not.toContain('boss');
      }
    }
  });

  it('writes in the requested language: sets differ between locales for every occasion', async () => {
    for (const occasion of OCCASION_KINDS) {
      const texts = await Promise.all(
        LOCALES.map(async (l) =>
          (await provider.fallbackFor(request(occasion, 'friend', l))).items
            .map((m) => m.text)
            .join('|'),
        ),
      );
      expect(new Set(texts).size).toBe(LOCALES.length);
    }
  });

  it('gives different messages for every occasion within a locale (pairwise)', async () => {
    for (const locale of LOCALES) {
      const entries = await Promise.all(
        OCCASION_KINDS.map(async (o) => ({
          occasion: o,
          set: await provider.fallbackFor(request(o, 'friend', locale)),
        })),
      );
      for (const [i, a] of entries.entries()) {
        for (const b of entries.slice(i + 1)) {
          expect(a.set.equals(b.set), `${locale}: ${a.occasion} vs ${b.occasion}`).toBe(false);
        }
      }
    }
  });

  it('writes each locale in its own language (known marker per locale)', async () => {
    const markers = {
      en: /birthday/i,
      'pt-BR': /parab[ée]ns|anivers[áa]rio/i,
      es: /cumplea[ñn]os/i,
    };
    for (const locale of LOCALES) {
      const set = await provider.fallbackFor(request('birthday', 'friend', locale));
      const joined = set.items.map((m) => m.text).join(' ');
      expect(joined, locale).toMatch(markers[locale]);
      for (const other of LOCALES.filter((l) => l !== locale)) {
        expect(joined, `${locale} must not look like ${other}`).not.toMatch(
          other === 'en' ? /birthday/i : other === 'es' ? /cumplea[ñn]os/i : /parab[ée]ns/i,
        );
      }
    }
  });

  it('is deterministic', async () => {
    const a = await provider.fallbackFor(request('graduation', 'child', 'pt-BR'));
    const b = await new DefaultFallbackProvider().fallbackFor(
      request('graduation', 'child', 'pt-BR'),
    );
    expect(a.equals(b)).toBe(true);
  });

  it('does not depend on the tenant (code defaults are global)', async () => {
    const other = {
      ...request('holiday', 'client', 'es'),
      tenantId: unwrap(TenantId.create('zeta')),
    };
    const a = await provider.fallbackFor(other);
    const b = await provider.fallbackFor(request('holiday', 'client', 'es'));
    expect(a.equals(b)).toBe(true);
  });

  it('rejects (never throws synchronously) on a forged request with an unknown occasion', async () => {
    const forged = { ...request('birthday', 'friend', 'en'), occasion: { kind: 'bogus' } };
    const call = provider.fallbackFor(forged as unknown as FallbackRequest);
    await expect(call).rejects.toThrow(/bogus/);
  });

  it('rejects when the request is malformed (no locale)', async () => {
    const forged = { tenantId, occasion: { kind: 'birthday' } } as unknown as FallbackRequest;
    await expect(provider.fallbackFor(forged)).rejects.toThrow();
  });
});
