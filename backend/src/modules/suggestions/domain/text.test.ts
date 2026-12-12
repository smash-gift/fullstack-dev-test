import { describe, expect, it } from 'vitest';
import { codePointLength, collapseWhitespace, containsForbiddenControl } from './text.js';

describe('text helpers', () => {
  it('counts code points, not UTF-16 units', () => {
    expect(codePointLength('abc')).toBe(3);
    expect(codePointLength('\u{1F389}')).toBe(1);
    expect(codePointLength('日本語')).toBe(3);
  });

  it('collapses whitespace runs (including NBSP) and trims', () => {
    expect(collapseWhitespace('  a \u00a0  b  ')).toBe('a b');
  });

  it.each([
    ['LF', '\n'],
    ['TAB', '\t'],
    ['NUL', '\u0000'],
    ['C1 control', '\u0085'],
    ['line separator', '\u2028'],
    ['paragraph separator', '\u2029'],
    ['bidi override RLO', '\u202e'],
    ['bidi isolate', '\u2066'],
    ['lone surrogate', '\ud800'],
    ['zero width space', '\u200b'],
    ['left-to-right mark', '\u200e'],
    ['right-to-left mark', '\u200f'],
    ['arabic letter mark', '\u061c'],
    ['word joiner', '\u2060'],
    ['byte order mark', '\ufeff'],
    ['soft hyphen', '\u00ad'],
    ['tag latin small a', '\u{E0061}'],
    ['tag cancel', '\u{E007F}'],
    ['tag block start', '\u{E0000}'],
    ['private use', '\ue000'],
    ['private use plane 15', '\u{F0000}'],
    ['noncharacter FFFE', '\ufffe'],
    ['noncharacter FFFF', '\uffff'],
    ['interlinear annotation', '\ufff9'],
    ['unassigned', '\u0378'],
  ])('flags %s embedded in text', (_name, ch) => {
    expect(containsForbiddenControl(`a${ch}b`)).toBe(true);
  });

  it.each([
    'Café',
    'Ação',
    'niño',
    '日本語',
    '\u{1F468}\u200d\u{1F469}\u200d\u{1F467}',
    '❤\ufe0f',
    'a b',
  ])('keeps letters, accents, emoji, variation selector and the emoji joiner: %s', (good) => {
    expect(containsForbiddenControl(good)).toBe(false);
  });
});
