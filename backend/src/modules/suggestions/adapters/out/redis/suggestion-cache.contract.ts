import { describe, expect, it } from 'vitest';
import type {
  SuggestionCache,
  SuggestionCacheKey,
} from '../../../application/ports/suggestion-cache.js';
import { makeSet } from './testing/helpers.js';

const BASE: SuggestionCacheKey = {
  tenantId: 'contract-acme',
  promptVersion: 'v1',
  configVersion: 'cfg-1',
  occasion: { kind: 'birthday' },
  relationship: { kind: 'friend' },
  locale: 'en',
};

// What every SuggestionCache must honour, so the in-memory fake the use-case tests rely on cannot
// drift from the Redis adapter. Each test uses its own tenant id: the real backend is shared.
export function runSuggestionCacheContract(name: string, make: () => SuggestionCache): void {
  describe(`SuggestionCache contract: ${name}`, () => {
    it('misses on an unknown entry', async () => {
      expect(await make().get({ ...BASE, tenantId: 'contract-unknown' })).toBeUndefined();
    });

    it('returns what was stored under the same entry', async () => {
      const cache = make();
      const entry = { ...BASE, tenantId: 'contract-roundtrip' };
      const set = makeSet('One', 'Two');
      await cache.set(entry, set);
      expect((await cache.get(entry))?.equals(set)).toBe(true);
    });

    // Plan section 12: separate entry per tenant; design #9 adds promptVersion and configVersion.
    it.each([
      ['tenant', { tenantId: 'contract-other' }],
      ['prompt version', { promptVersion: 'v2' }],
      ['config version', { configVersion: 'cfg-2' }],
      ['locale', { locale: 'pt-BR' }],
      ['occasion', { occasion: { kind: 'wedding' } }],
      ['occasion label', { occasion: { kind: 'other', label: 'promotion' } }],
      ['relationship', { relationship: { kind: 'parent' } }],
    ] as const)('does not serve an entry stored under another %s', async (_label, change) => {
      const cache = make();
      const stored = { ...BASE, tenantId: 'contract-separation' };
      await cache.set(stored, makeSet('One', 'Two'));
      expect(await cache.get({ ...stored, ...change })).toBeUndefined();
    });

    it('overwrites an existing entry', async () => {
      const cache = make();
      const entry = { ...BASE, tenantId: 'contract-overwrite' };
      await cache.set(entry, makeSet('Old one', 'Old two'));
      const fresh = makeSet('New one', 'New two');
      await cache.set(entry, fresh);
      expect((await cache.get(entry))?.equals(fresh)).toBe(true);
    });
  });
}
