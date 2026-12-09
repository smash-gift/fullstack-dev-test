import { describe, expect, test } from 'vitest';
import { GiftRequest } from './gift-request.js';
import { checkSuggestions } from './suggestion-guardrails.js';
import type { GuardrailViolation } from './suggestion-guardrails.types.js';

const request = (exclude: string[] = []) =>
  GiftRequest.create({
    occasion: 'birthday',
    relationship: 'female_friend',
    tone: 'heartfelt',
    exclude,
  });

const first = 'Happy birthday, have a wonderful day!';
const second = 'Wishing you a year full of joy.';
const third = 'Another trip around the sun, well done!';

describe('checkSuggestions', () => {
  test('accepts 2 or 3 valid messages', () => {
    expect(checkSuggestions([first, second], request())).toEqual({ ok: true });
    expect(checkSuggestions([first, second, third], request())).toEqual({
      ok: true,
    });
  });

  test.each<[GuardrailViolation, string[], string[]?]>([
    ['count', [first]],
    ['count', [first, second, third, 'One more for the road!']],
    ['length', [first, 'Too short']],
    ['length', [first, 'a'.repeat(201)]],
    ['placeholder', [first, 'Happy birthday, [Name]!']],
    ['placeholder', [first, 'Happy birthday, {name}!']],
    ['placeholder', [first, 'Happy birthday, <name>!']],
    ['url', [first, 'See your gift at https://example.com']],
    ['url', [first, 'See your gift at www.example.com']],
    ['url', [first, 'See your gift at example.com today']],
    ['duplicate', [first, first.toUpperCase()]],
    ['excluded', [first, second], [` ${second.toLowerCase()} `]],
  ])('reports %s', (reason, texts, exclude) => {
    expect(checkSuggestions(texts, request(exclude))).toEqual({
      ok: false,
      reason,
    });
  });
});
