import { describe, expect, test } from 'vitest';
import { suggestionRequestSchema } from './contract.js';

describe('suggestionRequestSchema', () => {
  const valid = { occasion: 'birthday', relationship: 'female_friend' };
  const accepts = (input: object) =>
    suggestionRequestSchema.safeParse({ ...valid, ...input }).success;

  test('takes ids from the lists and fills in the defaults', () => {
    expect(suggestionRequestSchema.parse(valid)).toEqual({
      ...valid,
      tone: 'heartfelt',
      exclude: [],
    });
  });

  test('trims free text', () => {
    expect(
      suggestionRequestSchema.parse({
        occasion: ' Bodas de prata ',
        relationship: 'Sogra\n',
      }),
    ).toMatchObject({ occasion: 'Bodas de prata', relationship: 'Sogra' });
  });

  test.each(['occasion', 'relationship'])(
    '%s takes 2 to 50 characters of free text after trimming',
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
