import { describe, expect, it } from 'vitest';
import { Locale, LOCALES } from './locale.js';
import { SENTINEL, unwrap, unwrapErr } from './testing.js';

describe('Locale', () => {
  it('supports en, pt-BR and es', () => {
    expect(LOCALES).toEqual(['en', 'pt-BR', 'es']);
  });

  it.each([
    ['en', 'en'],
    ['EN', 'en'],
    ['pt-BR', 'pt-BR'],
    ['pt-br', 'pt-BR'],
    ['PT-BR', 'pt-BR'],
    ['es', 'es'],
    ['ES', 'es'],
    ['  es ', 'es'],
  ])('normalises %s to %s', (input, expected) => {
    expect(unwrap(Locale.create(input)).value).toBe(expected);
  });

  it.each(['', 'pt', 'fr', 'pt_BR', 'en-US', 'e\u200bn', 5, null, undefined, {}])(
    'rejects %s',
    (input) => {
      expect(unwrapErr(Locale.create(input)).field).toBe('locale');
    },
  );

  it('does not echo the rejected input in the error', () => {
    expect(JSON.stringify(unwrapErr(Locale.create(SENTINEL)))).not.toContain(SENTINEL);
  });

  it('compares by value and is immutable', () => {
    const a = unwrap(Locale.create('PT-br'));
    const b = unwrap(Locale.create('pt-BR'));
    expect(a.equals(b)).toBe(true);
    expect(Object.isFrozen(a)).toBe(true);
    expect(() => {
      (a as unknown as { value: string }).value = 'en';
    }).toThrow(TypeError);
  });
});
