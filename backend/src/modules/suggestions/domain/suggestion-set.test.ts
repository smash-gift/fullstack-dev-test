import { describe, expect, it } from 'vitest';
import { GiftMessage } from './gift-message.js';
import { SuggestionSet } from './suggestion-set.js';
import { unwrap, unwrapErr } from './testing.js';

const msg = (text: string): GiftMessage => unwrap(GiftMessage.create(text));

describe('SuggestionSet', () => {
  it('accepts 2 messages and preserves order', () => {
    const s = unwrap(SuggestionSet.create([msg('one'), msg('two')]));
    expect(s.items.map((m) => m.text)).toEqual(['one', 'two']);
    expect(s.size).toBe(2);
  });

  it('accepts 3 messages', () => {
    const s = unwrap(SuggestionSet.create([msg('c'), msg('a'), msg('b')]));
    expect(s.items.map((m) => m.text)).toEqual(['c', 'a', 'b']);
  });

  it.each([0, 1, 4])('rejects %i messages', (n) => {
    const items = Array.from({ length: n }, (_v, i) => msg(`m${String(i)}`));
    expect(unwrapErr(SuggestionSet.create(items)).field).toBe('suggestions');
  });

  it('rejects duplicates ignoring case and whitespace', () => {
    unwrapErr(SuggestionSet.create([msg('Hello there'), msg('hello   THERE')]));
    unwrapErr(SuggestionSet.create([msg('a'), msg('b'), msg('A')]));
  });

  it('rejects Unicode-equal duplicates (composed vs decomposed)', () => {
    unwrapErr(SuggestionSet.create([msg('Café'), msg('Café')]));
    unwrapErr(SuggestionSet.create([msg('CAFÉ'), msg('café')]));
  });

  it('rejects non-array input and non GiftMessage items', () => {
    unwrapErr(SuggestionSet.create('nope'));
    unwrapErr(SuggestionSet.create([msg('a'), 'b']));
    unwrapErr(SuggestionSet.create([msg('a'), { text: 'b' }]));
  });

  it('is not affected by later changes to the input array', () => {
    const input = [msg('a'), msg('b')];
    const s = unwrap(SuggestionSet.create(input));
    input.push(msg('c'));
    expect(s.size).toBe(2);
  });

  it('compares by value, in order', () => {
    const a = unwrap(SuggestionSet.create([msg('a'), msg('b')]));
    const b = unwrap(SuggestionSet.create([msg('a'), msg('b')]));
    const c = unwrap(SuggestionSet.create([msg('b'), msg('a')]));
    expect(a.equals(b)).toBe(true);
    expect(a.equals(c)).toBe(false);
  });

  it('is immutable', () => {
    const s = unwrap(SuggestionSet.create([msg('a'), msg('b')]));
    expect(Object.isFrozen(s)).toBe(true);
    expect(Object.isFrozen(s.items)).toBe(true);
    expect(() => {
      (s.items as GiftMessage[]).push(msg('c'));
    }).toThrow(TypeError);
  });
});
