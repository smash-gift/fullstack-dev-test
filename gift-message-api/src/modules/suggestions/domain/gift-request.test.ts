import { describe, expect, test } from 'vitest';
import { ValidationError } from '../../../shared/errors/validation.error.js';
import { GiftRequest } from './gift-request.js';
import type { GiftRequestInput } from './gift-request.types.js';

const request = (input: Partial<GiftRequestInput> = {}) =>
  GiftRequest.create({
    occasion: 'birthday',
    relationship: 'female_friend',
    tone: 'heartfelt',
    exclude: [],
    ...input,
  });

describe('GiftRequest', () => {
  test('takes ids from the lists as they are', () => {
    const created = request({
      occasion: 'mothers_day',
      relationship: 'female_teacher',
    });

    expect(created.occasion).toBe('mothers_day');
    expect(created.relationship).toBe('female_teacher');
  });

  test.each([
    ['  Bodas   de Prata ', 'bodas de prata'],
    ['Sogra d’Ana', "sogra d'ana"],
    ['Mother-In-Law', 'mother-in-law'],
    ['İzmir', 'i̇zmir'],
    [' BIRTHDAY ', 'birthday'],
  ])('normalizes free text %j to %j', (raw, normalized) => {
    const created = request({ occasion: raw, relationship: raw });

    expect(created.occasion).toBe(normalized);
    expect(created.relationship).toBe(normalized);
  });

  test('takes an id in any case, as it normalizes before looking it up', () => {
    const created = request({
      occasion: ' Mothers_Day ',
      relationship: 'FEMALE_FRIEND',
    });

    expect(created.occasion).toBe('mothers_day');
    expect(created.relationship).toBe('female_friend');
  });

  test.each<Partial<GiftRequestInput>>([
    { occasion: 'a' },
    { occasion: 'a'.repeat(51) },
    { occasion: 'not_an_id' },
    { relationship: 'friend 2' },
    { relationship: 'b-day!' },
    { relationship: '--' },
    { tone: 'sarcastic' },
    { exclude: Array.from({ length: 7 }, () => 'Feliz aniversário!') },
    { exclude: ['a'.repeat(201)] },
  ])('rejects %j', (input) => {
    expect(() => request(input)).toThrow(ValidationError);
  });

  test('the cache key ignores exclude and follows the normalized fields', () => {
    const key = request().cacheKey('v1');

    expect(
      request({
        occasion: ' Birthday ',
        exclude: ['Feliz aniversário!'],
      }).cacheKey('v1'),
    ).toBe(key);
    expect(request({ relationship: 'male_friend' }).cacheKey('v1')).not.toBe(
      key,
    );
    expect(request({ tone: 'funny' }).cacheKey('v1')).not.toBe(key);
    expect(request().cacheKey('v2')).not.toBe(key);
  });

  test('knows when it has exclusions', () => {
    expect(request().hasExclusions).toBe(false);
    expect(request({ exclude: ['Feliz aniversário!'] }).hasExclusions).toBe(
      true,
    );
  });
});
