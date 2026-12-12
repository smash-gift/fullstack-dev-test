import { describe, expect, it } from 'vitest';
import { Tone, TenantLocale } from './index.js';
import { unwrap, unwrapErr } from './testing/index.js';

describe('Tone', () => {
  it('normalises and compares by value', () => {
    expect(unwrap(Tone.create(' warm ')).equals(unwrap(Tone.create('warm')))).toBe(true);
    expect(unwrap(Tone.create('warm')).equals(unwrap(Tone.create('formal')))).toBe(false);
  });

  it('rejects delimiters and over-long text', () => {
    expect(unwrapErr(Tone.create('<x>'))).toMatchObject({ field: 'defaultTone' });
    expect(Tone.create('a'.repeat(41)).ok).toBe(false);
  });
});

describe('TenantLocale', () => {
  it('compares by value and is strict about spelling', () => {
    expect(unwrap(TenantLocale.create('pt-BR')).equals(unwrap(TenantLocale.create('pt-BR')))).toBe(
      true,
    );
    expect(unwrap(TenantLocale.create('en')).equals(unwrap(TenantLocale.create('es')))).toBe(false);
    expect(TenantLocale.create('pt-br').ok).toBe(false);
  });
});
