import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTtlCache } from '../src/lib/cache';
import { buildFallbackSuggestions } from '../src/services/fallback';

afterEach(() => {
  vi.useRealTimers();
});

describe('TTL cache', () => {
  it('returns a stored value before the TTL expires', () => {
    vi.useFakeTimers();
    const cache = createTtlCache({ ttlMs: 1000 });

    cache.set('birthday|friend', ['Um.', 'Dois.']);

    expect(cache.get('birthday|friend')).toEqual(['Um.', 'Dois.']);
  });

  it('drops a value after the TTL expires', () => {
    vi.useFakeTimers();
    const cache = createTtlCache({ ttlMs: 1000 });

    cache.set('birthday|friend', ['Um.']);
    vi.advanceTimersByTime(1001);

    expect(cache.get('birthday|friend')).toBeUndefined();
  });

  it('is disabled when the TTL is zero', () => {
    const cache = createTtlCache({ ttlMs: 0 });

    cache.set('k', ['Um.']);

    expect(cache.get('k')).toBeUndefined();
    expect(cache.size).toBe(0);
  });

  it('evicts the oldest entry when the cap is reached', () => {
    const cache = createTtlCache({ ttlMs: 10_000, maxEntries: 2 });

    cache.set('a', ['A']);
    cache.set('b', ['B']);
    cache.set('c', ['C']);

    expect(cache.size).toBe(2);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('b')).toEqual(['B']);
    expect(cache.get('c')).toEqual(['C']);
  });
});

describe('fallback messages', () => {
  it('always returns three messages for the same occasion type', () => {
    const messages = buildFallbackSuggestions({ occasion: 'birthday', relationship: 'friend' });

    expect(messages).toHaveLength(3);
  });

  it('classifies the occasion ignoring case and accents', () => {
    expect(buildFallbackSuggestions({ occasion: 'Aniversário', relationship: 'amigo' })[0]).toContain(
      'aniversário',
    );
    expect(buildFallbackSuggestions({ occasion: 'CASAMENTO', relationship: 'colega' })[0]).toContain(
      'casamento',
    );
    expect(buildFallbackSuggestions({ occasion: 'obrigado', relationship: 'chefe' })[0]).toContain(
      'Gratidão',
    );
    expect(
      buildFallbackSuggestions({ occasion: 'formatura', relationship: 'primo' })[0],
    ).toContain('presente');
  });

  it('does not share the internal template array between calls', () => {
    const first = buildFallbackSuggestions({ occasion: 'birthday', relationship: 'friend' });
    first.push('mutated');

    expect(buildFallbackSuggestions({ occasion: 'birthday', relationship: 'friend' })).toHaveLength(3);
  });
});
