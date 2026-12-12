// Shared behaviour of the "known kind, or `other` plus a free label" value objects (Occasion and
// Relationship). Each test file calls this once and adds only what is specific to it (the approved
// list of kinds and describe()).
import { describe, expect, it } from 'vitest';
import type { Result, ValidationError } from '../../shared/kernel/index.js';
import { SENTINEL, unwrap, unwrapErr } from './testing.js';

interface KindValue<T> {
  readonly kind: string;
  readonly label: string | undefined;
  equals(other: T): boolean;
}

interface Contract<T extends KindValue<T>> {
  readonly name: string;
  /** Prefix of every `field` path reported by the VO, e.g. `occasion`. */
  readonly field: string;
  readonly create: (input: unknown) => Result<T, ValidationError>;
  readonly knownKind: string;
  readonly otherKnownKind: string;
}

export function kindWithLabelContract<T extends KindValue<T>>(c: Contract<T>): void {
  const other = (label: unknown): unknown => ({ kind: 'other', label });

  describe(`${c.name} (kind + label contract)`, () => {
    it('accepts a known kind without label', () => {
      const v = unwrap(c.create({ kind: c.knownKind }));
      expect(v.kind).toBe(c.knownKind);
      expect(v.label).toBeUndefined();
    });

    it('treats an explicit undefined label as absent', () => {
      expect(unwrap(c.create({ kind: c.knownKind, label: undefined })).label).toBeUndefined();
    });

    it('accepts other with a label and normalises whitespace', () => {
      const v = unwrap(c.create(other('  Some   thing \u00a0 else ')));
      expect(v.kind).toBe('other');
      expect(v.label).toBe('Some thing else');
    });

    it('accepts labels in any language', () => {
      const label = 'Formatura — ação é ñ 日本語';
      expect(unwrap(c.create(other(label))).label).toBe(label);
    });

    it('allows single double quotes and apostrophes', () => {
      expect(unwrap(c.create(other('The "big" day, Mother\'s'))).label).toBe(
        'The "big" day, Mother\'s',
      );
    });

    describe('length (code points, after normalisation)', () => {
      it('accepts exactly 40 and rejects 41', () => {
        unwrap(c.create(other('a'.repeat(40))));
        const e = unwrapErr(c.create(other('a'.repeat(41))));
        expect(e.field).toBe(`${c.field}.label`);
      });

      it('counts an emoji as one code point (40 ok, 41 rejected)', () => {
        unwrap(c.create(other('\u{1F389}'.repeat(40))));
        unwrapErr(c.create(other('\u{1F389}'.repeat(41))));
      });

      it('accepts 39 letters + emoji (40) and rejects 40 letters + emoji (41)', () => {
        unwrap(c.create(other(`${'a'.repeat(39)}\u{1F389}`)));
        unwrapErr(c.create(other(`${'a'.repeat(40)}\u{1F389}`)));
      });

      it('measures after trimming and collapsing', () => {
        unwrap(c.create(other(`  ${'a'.repeat(40)}  `)));
        unwrap(c.create(other(`${'a'.repeat(20)}     ${'a'.repeat(19)}`)));
      });

      it('measures the compatibility-normalised form (one char can expand)', () => {
        // U+3231 expands to three characters under NFKC.
        unwrap(c.create(other(`${'a'.repeat(37)}㈱`)));
        unwrapErr(c.create(other(`${'a'.repeat(38)}㈱`)));
      });
    });

    describe('Unicode normalisation (NFKC)', () => {
      it('stores the NFKC form', () => {
        expect(unwrap(c.create(other('Ａｂｃ'))).label).toBe('Abc');
      });

      it.each([
        ['fullwidth angle brackets', '＜b＞'],
        ['fullwidth braces', '｛x｝'],
        ['small angle brackets', '﹤x﹥'],
        ['fullwidth quotation marks', 'a＂＂＂b'],
        ['fullwidth grave accent', 'a｀b'],
      ])('rejects homoglyph delimiters: %s', (_n, label) => {
        expect(unwrapErr(c.create(other(label))).field).toBe(`${c.field}.label`);
      });
    });

    describe('rejections', () => {
      it.each([
        ['missing label', { kind: 'other' }],
        ['empty label', other('')],
        ['blank label', other('   ')],
        ['non-string label', other(5)],
        ['null label', other(null)],
        ['label on a known kind', { kind: c.knownKind, label: 'x' }],
        ['unknown kind', { kind: 'party' }],
        ['kind with wrong case', { kind: c.knownKind.toUpperCase() }],
        ['non-string kind', { kind: 1 }],
        ['missing kind', {}],
        ['newline in label', other('a\nb')],
        ['carriage return in label', other('a\rb')],
        ['tab in label', other('a\tb')],
        ['null char in label', other('a\u0000b')],
        ['line separator in label', other('a\u2028b')],
        ['paragraph separator in label', other('a\u2029b')],
        ['bidi override in label', other('a\u202eb')],
        ['zero width space', other('a\u200bb')],
        ['left-to-right mark', other('a\u200eb')],
        ['right-to-left mark', other('a\u200fb')],
        ['arabic letter mark', other('a\u061cb')],
        ['word joiner', other('a\u2060b')],
        ['byte order mark', other('a\ufeffb')],
        ['soft hyphen', other('a\u00adb')],
        ['tag characters (invisible ASCII smuggling)', other('a\u{E0069}\u{E0067}b')],
        ['private use', other('a\ue000b')],
        ['noncharacter', other('a\ufffeb')],
        ['angle bracket', other('a <b>')],
        ['closing angle bracket', other('a>')],
        ['open brace', other('{x')],
        ['close brace', other('x}')],
        ['backtick', other('a`b')],
        ['triple quotes', other('a"""b')],
        ['triple quotes split by a zero width space', other('a"\u200b""b')],
        ['null', null],
        ['string', c.knownKind],
        ['number', 5],
        ['array', [{ kind: c.knownKind }]],
        ['undefined', undefined],
      ])('rejects %s', (_name, input) => {
        const e = unwrapErr(c.create(input));
        expect(e.code).toBe('validation');
        expect(e.field.startsWith(c.field)).toBe(true);
      });
    });

    describe('log hygiene: errors never echo the input', () => {
      it.each([
        ['bad kind', { kind: SENTINEL }],
        ['bad label (delimiter)', other(`${SENTINEL}<`)],
        ['bad label (control)', other(`${SENTINEL}\n`)],
        ['bad label (length)', other(SENTINEL.repeat(10))],
        ['label on known kind', { kind: c.knownKind, label: SENTINEL }],
      ])('%s', (_n, input) => {
        const e = unwrapErr(c.create(input));
        expect(JSON.stringify(e)).not.toContain(SENTINEL);
      });
    });

    describe('robust input reading', () => {
      it('accepts an object with a null prototype', () => {
        const input = Object.assign(Object.create(null) as object, { kind: c.knownKind });
        expect(unwrap(c.create(input)).kind).toBe(c.knownKind);
      });

      it('rejects an inherited kind', () => {
        unwrapErr(c.create(Object.create({ kind: c.knownKind }) as object));
      });

      it('rejects a class instance', () => {
        class Fake {
          readonly kind = 'birthday';
        }
        unwrapErr(c.create(new Fake()));
      });

      it('rejects a kind that is only reachable through a proxy trap, not an own property', () => {
        const sneaky = new Proxy(
          {},
          { get: (_t, key) => (key === 'kind' ? c.knownKind : undefined) },
        );
        unwrapErr(c.create(sneaky));
      });

      it('returns a ValidationError when a getter throws, without leaking its message', () => {
        const input = Object.defineProperty({}, 'kind', {
          enumerable: true,
          get() {
            throw new Error(SENTINEL);
          },
        });
        const e = unwrapErr(c.create(input));
        expect(e.code).toBe('validation');
        expect(JSON.stringify(e)).not.toContain(SENTINEL);
      });

      it('returns a ValidationError when a proxy trap throws', () => {
        const hostile = new Proxy(
          {},
          {
            getPrototypeOf() {
              throw new Error(SENTINEL);
            },
          },
        );
        expect(unwrapErr(c.create(hostile)).code).toBe('validation');
      });

      it('reads kind and label exactly once each', () => {
        let reads = 0;
        const input = {
          get kind() {
            reads += 1;
            return 'other';
          },
          get label() {
            reads += 1;
            return 'Fine label';
          },
        };
        expect(unwrap(c.create(input)).label).toBe('Fine label');
        expect(reads).toBe(2);
      });
    });

    it('compares by value', () => {
      const a = unwrap(c.create({ kind: c.knownKind }));
      expect(a.equals(unwrap(c.create({ kind: c.knownKind })))).toBe(true);
      expect(a.equals(unwrap(c.create({ kind: c.otherKnownKind })))).toBe(false);
      expect(unwrap(c.create(other('A  b'))).equals(unwrap(c.create(other('A b'))))).toBe(true);
      expect(unwrap(c.create(other('A'))).equals(unwrap(c.create(other('B'))))).toBe(false);
    });

    it('is immutable', () => {
      const v = unwrap(c.create({ kind: c.knownKind }));
      expect(Object.isFrozen(v)).toBe(true);
      expect(() => {
        (v as unknown as { kind: string }).kind = 'x';
      }).toThrow(TypeError);
    });
  });
}
