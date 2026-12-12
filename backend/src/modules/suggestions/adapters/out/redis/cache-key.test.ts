import { describe, expect, it } from 'vitest';
import type { SuggestionCacheKey } from '../../../application/ports/suggestion-cache.js';
import { buildSuggestionCacheKey } from './cache-key.js';

const base: SuggestionCacheKey = {
  tenantId: 'acme',
  promptVersion: 'v1',
  configVersion: 'cfg-1',
  occasion: { kind: 'birthday' },
  relationship: { kind: 'friend' },
  locale: 'en',
};

describe('buildSuggestionCacheKey', () => {
  it('has the documented shape with a sha256 hex suffix', () => {
    expect(buildSuggestionCacheKey(base)).toMatch(/^sugg:acme:v1:cfg-1:[0-9a-f]{64}$/);
  });

  it('is stable for equal keys', () => {
    expect(buildSuggestionCacheKey({ ...base })).toBe(buildSuggestionCacheKey(base));
  });

  it.each<[string, Partial<SuggestionCacheKey>]>([
    ['tenant', { tenantId: 'globex' }],
    ['prompt version', { promptVersion: 'v2' }],
    ['config version', { configVersion: 'cfg-2' }],
    ['occasion kind', { occasion: { kind: 'wedding' } }],
    ['occasion label', { occasion: { kind: 'other', label: 'promotion' } }],
    ['relationship kind', { relationship: { kind: 'boss' } }],
    ['relationship label', { relationship: { kind: 'other', label: 'neighbour' } }],
    ['locale', { locale: 'pt-BR' }],
  ])('changes when the %s changes', (_name, override) => {
    expect(buildSuggestionCacheKey({ ...base, ...override })).not.toBe(
      buildSuggestionCacheKey(base),
    );
  });

  it('keeps different labels apart even when they share a delimiter-like text', () => {
    const a = buildSuggestionCacheKey({ ...base, occasion: { kind: 'other', label: 'a","b' } });
    const b = buildSuggestionCacheKey({ ...base, occasion: { kind: 'other', label: 'a' } });
    expect(a).not.toBe(b);
  });

  it('never exposes user label text in the key', () => {
    const key = buildSuggestionCacheKey({
      ...base,
      occasion: { kind: 'other', label: 'SECRET-xyz' },
    });
    expect(key).not.toContain('SECRET');
  });
});
