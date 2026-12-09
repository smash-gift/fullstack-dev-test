import { describe, expect, test } from 'vitest';
import { suggestionRequestSchema } from './contract.js';

describe('suggestionRequestSchema', () => {
  const valid = { occasion: 'birthday', relationship: 'friend' };
  const accepts = (input: object) =>
    suggestionRequestSchema.safeParse({ ...valid, ...input }).success;

  test('trims occasion and relationship and fills in the defaults', () => {
    expect(
      suggestionRequestSchema.parse({
        occasion: ' birthday ',
        relationship: 'friend\n',
      }),
    ).toEqual({
      occasion: 'birthday',
      relationship: 'friend',
      tone: 'heartfelt',
      exclude: [],
    });
  });

  test.each(['occasion', 'relationship'])(
    '%s takes 2 to 50 characters after trimming',
    (field) => {
      expect(accepts({ [field]: 'ab' })).toBe(true);
      expect(accepts({ [field]: 'a'.repeat(50) })).toBe(true);
      expect(accepts({ [field]: ' a ' })).toBe(false);
      expect(accepts({ [field]: 'a'.repeat(51) })).toBe(false);
    },
  );

  test('rejects an unknown tone', () => {
    expect(accepts({ tone: 'sarcastic' })).toBe(false);
  });

  test('takes up to 6 exclusions of up to 200 characters', () => {
    const list = (n: number, length: number) =>
      Array.from({ length: n }, () => 'a'.repeat(length));

    expect(accepts({ exclude: list(6, 200) })).toBe(true);
    expect(accepts({ exclude: list(7, 10) })).toBe(false);
    expect(accepts({ exclude: list(1, 201) })).toBe(false);
  });
});
