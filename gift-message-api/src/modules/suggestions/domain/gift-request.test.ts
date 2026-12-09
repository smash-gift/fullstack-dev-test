import { describe, expect, test } from 'vitest';
import { ValidationError } from '../../../shared/errors/validation.error.js';
import { GiftRequest } from './gift-request.js';
import type { GiftRequestInput } from './gift-request.types.js';

const request = (input: Partial<GiftRequestInput> = {}) =>
  GiftRequest.create({
    occasion: 'birthday',
    relationship: 'friend',
    tone: 'heartfelt',
    exclude: [],
    ...input,
  });

describe('GiftRequest', () => {
  test.each([
    ['  New   Baby ', 'new baby'],
    ['Mother-In-Law', 'mother-in-law'],
    ['Valentine’s Day', "valentine's day"],
    ['Aniversário', 'aniversário'],
    ['İzmir', 'i̇zmir'],
  ])('normalizes %j to %j', (raw, normalized) => {
    const created = request({ occasion: raw, relationship: raw });

    expect(created.occasion).toBe(normalized);
    expect(created.relationship).toBe(normalized);
  });

  test.each<Partial<GiftRequestInput>>([
    { occasion: 'a' },
    { occasion: 'a'.repeat(51) },
    { relationship: 'friend 2' },
    { relationship: 'b-day!' },
    { relationship: '--' },
    { tone: 'sarcastic' },
    { exclude: Array.from({ length: 7 }, () => 'Happy birthday!') },
    { exclude: ['a'.repeat(201)] },
  ])('rejects %j', (input) => {
    expect(() => request(input)).toThrow(ValidationError);
  });

  test('the cache key ignores exclude and follows the normalized fields', () => {
    const key = request().cacheKey('v1');

    expect(
      request({
        occasion: ' Birthday ',
        exclude: ['Happy birthday!'],
      }).cacheKey('v1'),
    ).toBe(key);
    expect(request({ tone: 'funny' }).cacheKey('v1')).not.toBe(key);
    expect(request().cacheKey('v2')).not.toBe(key);
  });

  test('knows when it has exclusions', () => {
    expect(request().hasExclusions).toBe(false);
    expect(request({ exclude: ['Happy birthday!'] }).hasExclusions).toBe(true);
  });
});
