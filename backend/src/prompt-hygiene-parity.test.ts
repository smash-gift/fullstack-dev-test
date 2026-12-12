import { describe, expect, it } from 'vitest';
import { Occasion } from './modules/suggestions/index.js';
import { BrandVoice, Tone } from './modules/tenancy/index.js';

// Tenancy mirrors suggestions' free-text rules (modules cannot import each other's internals), so
// this test feeds both the same inputs and fails when one side's rules drift from the other.
const CASES: readonly (readonly [string, string])[] = [
  ['plain text', 'Mother day'],
  ['accents and emoji', 'Formatura \u{1F393} da João'],
  ['single quote', "Mother's Day"],
  ['padded whitespace', '  spaced   out  '],
  ['tag', 'a <b> c'],
  ['closing tag', 'x </system>'],
  ['braces', '{{secret}}'],
  ['code fence', '```js'],
  ['block quote', 'say """hi"""'],
  ['fullwidth tag', '＜b＞'],
  ['newline', 'one\ntwo'],
  ['zero-width space', 'a\u200bb'],
  ['bidi override', 'a\u202eb'],
  ['tag character', 'a\u{E0041}b'],
  ['nbsp-only', '\u00a0\u00a0'],
  ['empty', ''],
  ['at the limit', 'a'.repeat(40)],
  ['over the limit', 'a'.repeat(41)],
];

const suggestionsAccepts = (text: string): string | undefined => {
  const result = Occasion.create({ kind: 'other', label: text });
  return result.ok ? result.value.label : undefined;
};

describe('prompt hygiene parity: tenancy vs suggestions label rules', () => {
  it.each(CASES)('%s', (_name, text) => {
    const expected = suggestionsAccepts(text);
    // Tone has the same 40-character cap as a label, so both sides share the exact limit too.
    const tone = Tone.create(text);
    expect(tone.ok).toBe(expected !== undefined);
    if (tone.ok) expect(tone.value.value).toBe(expected);
    // BrandVoice allows longer text, so compare it only where the length limit is not in play.
    if (text.length <= 40) {
      expect(BrandVoice.create(text).ok).toBe(expected !== undefined);
    }
  });
});
