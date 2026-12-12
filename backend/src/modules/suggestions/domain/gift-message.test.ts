import { describe, expect, it } from 'vitest';
import { GiftMessage } from './gift-message.js';
import { SENTINEL, unwrap, unwrapErr } from './testing.js';

describe('GiftMessage', () => {
  it('accepts a normal message and keeps it as is', () => {
    const text = 'Happy birthday, Ana! Wishing you a year full of joy.';
    expect(unwrap(GiftMessage.create(text)).text).toBe(text);
  });

  it('trims and collapses whitespace', () => {
    expect(unwrap(GiftMessage.create('  Parabéns   pelo  dia!  ')).text).toBe('Parabéns pelo dia!');
  });

  it('allows characters that are forbidden in prompt labels (it is output, not prompt input)', () => {
    unwrap(GiftMessage.create('You are <3 & "loved" {always}'));
  });

  it('keeps emoji joiner sequences', () => {
    unwrap(GiftMessage.create('Family \u{1F468}\u200d\u{1F469}\u200d\u{1F467}'));
  });

  describe('length (code points)', () => {
    it('accepts exactly 240 and rejects 241', () => {
      unwrap(GiftMessage.create('a'.repeat(240)));
      expect(unwrapErr(GiftMessage.create('a'.repeat(241))).field).toBe('giftMessage');
    });

    it('counts emoji as one code point (240 ok, 241 rejected)', () => {
      unwrap(GiftMessage.create('\u{1F389}'.repeat(240)));
      unwrapErr(GiftMessage.create('\u{1F389}'.repeat(241)));
    });

    it('accepts 239 letters + emoji and rejects 240 letters + emoji', () => {
      unwrap(GiftMessage.create(`${'a'.repeat(239)}\u{1F389}`));
      unwrapErr(GiftMessage.create(`${'a'.repeat(240)}\u{1F389}`));
    });
  });

  describe('rejections', () => {
    it.each([
      ['empty', ''],
      ['blank', '   '],
      ['newline', 'line one\nline two'],
      ['paragraph break', 'one\n\ntwo'],
      ['carriage return', 'a\rb'],
      ['tab', 'a\tb'],
      ['null char', 'a\u0000b'],
      ['line separator', 'a\u2028b'],
      ['paragraph separator', 'a\u2029b'],
      ['bidi override', 'a\u202eb'],
      ['zero width space', 'Hi\u200b there'],
      ['left-to-right mark', 'a\u200eb'],
      ['right-to-left mark', 'a\u200fb'],
      ['arabic letter mark', 'a\u061cb'],
      ['word joiner', 'a\u2060b'],
      ['byte order mark', 'a\ufeffb'],
      ['soft hyphen', 'a\u00adb'],
      ['tag characters (invisible ASCII smuggling)', 'Hi\u{E0069}\u{E0067}'],
      ['private use', 'a\ue000b'],
      ['noncharacter', 'a\ufffeb'],
      ['non-string', 42],
      ['null', null],
      ['undefined', undefined],
    ])('rejects %s', (_n, input) => {
      const e = unwrapErr(GiftMessage.create(input));
      expect(e.code).toBe('validation');
      expect(e.field).toBe('giftMessage');
    });

    it.each([
      ['control', `${SENTINEL}\n`],
      ['length', SENTINEL.repeat(30)],
      ['invisible', `${SENTINEL}\u200b`],
    ])('does not echo the input in the error (%s)', (_n, input) => {
      expect(JSON.stringify(unwrapErr(GiftMessage.create(input)))).not.toContain(SENTINEL);
    });
  });

  describe('Unicode normalisation', () => {
    it('stores NFC, so composed and decomposed forms are the same value', () => {
      const composed = unwrap(GiftMessage.create('Café'));
      const decomposed = unwrap(GiftMessage.create('Café'));
      expect(decomposed.text).toBe('Café');
      expect(decomposed.equals(composed)).toBe(true);
    });

    it('counts length after normalisation', () => {
      // 240 decomposed e + acute are 480 code points raw, 240 once composed.
      unwrap(GiftMessage.create('é'.repeat(240)));
      unwrapErr(GiftMessage.create('é'.repeat(241)));
    });
  });

  it('compares by value after normalisation', () => {
    const a = unwrap(GiftMessage.create('Hi  there'));
    const b = unwrap(GiftMessage.create('Hi there'));
    const c = unwrap(GiftMessage.create('hi there'));
    expect(a.equals(b)).toBe(true);
    expect(a.equals(c)).toBe(false);
    expect(a.sameContentAs(c)).toBe(true);
  });

  it('is immutable', () => {
    const m = unwrap(GiftMessage.create('Hello'));
    expect(Object.isFrozen(m)).toBe(true);
    expect(() => {
      (m as unknown as { text: string }).text = 'x';
    }).toThrow(TypeError);
  });
});
