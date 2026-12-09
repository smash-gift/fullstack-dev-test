import { describe, expect, test } from 'vitest';
import { fallbackMessages } from './fallback-catalog.js';
import { GiftRequest } from './gift-request.js';
import { checkSuggestions } from './suggestion-guardrails.js';

const request = (occasion: string, tone: string, exclude: string[] = []) =>
  GiftRequest.create({ occasion, relationship: 'mother', tone, exclude });

const occasions = [
  'birthday',
  'wedding',
  'thank_you',
  'graduation',
  'baby_shower',
  'wedding_anniversary',
];
const tones = ['heartfelt', 'formal', 'funny'];

describe('fallbackMessages', () => {
  test.each(
    occasions.flatMap((occasion) => tones.map((tone) => [occasion, tone])),
  )(
    '%s, %s: 3 messages of its own that pass the guardrails',
    (occasion, tone) => {
      const messages = fallbackMessages(request(occasion, tone));

      expect(messages).toHaveLength(3);
      expect(messages).not.toEqual(
        fallbackMessages(request('retirement', tone)),
      );
      expect(checkSuggestions(messages, request(occasion, tone))).toEqual({
        ok: true,
      });
    },
  );

  test.each(tones)('%s: the generic set passes the guardrails', (tone) => {
    const generic = request('retirement', tone);

    expect(checkSuggestions(fallbackMessages(generic), generic)).toEqual({
      ok: true,
    });
  });

  test('typed free text gets the same generic set as a listed occasion without its own', () => {
    expect(fallbackMessages(request('Bodas de prata', 'formal'))).toEqual(
      fallbackMessages(request('retirement', 'formal')),
    );
  });

  test('uses the generic set for an occasion with no messages of its own, in the tone asked', () => {
    const heartfelt = fallbackMessages(request('retirement', 'heartfelt'));

    expect(heartfelt).toHaveLength(3);
    expect(fallbackMessages(request('retirement', 'funny'))).not.toEqual(
      heartfelt,
    );
  });

  test('skips excluded messages and fills from the generic set', () => {
    const shown = fallbackMessages(request('birthday', 'funny'));
    const next = fallbackMessages(request('birthday', 'funny', shown));

    expect(next).toEqual(fallbackMessages(request('retirement', 'funny')));
  });

  test('still returns 3 new messages after 6 exclusions', () => {
    const shown: string[] = [];
    for (let round = 0; round < 3; round += 1) {
      const messages = fallbackMessages(request('retirement', 'formal', shown));

      expect(messages).toHaveLength(3);
      expect(messages.some((text) => shown.includes(text))).toBe(false);
      shown.push(...messages);
    }
  });
});
