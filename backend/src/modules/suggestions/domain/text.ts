// Text rules shared by every value object that wraps user- or model-provided text.

// Counting code points (not UTF-16 units) approximates what the user sees: an emoji or a Japanese
// character counts as one. It is only an approximation (a ZWJ emoji sequence or a letter with a
// combining mark is several code points), which is fine for a limit whose goal is bounding size.
export const codePointLength = (value: string): number => Array.from(value).length;

// Trim + collapse any whitespace run (NBSP and friends included) into a single space, so the same
// text always has one canonical form and comparisons are stable.
export const collapseWhitespace = (value: string): string => value.replace(/\s+/gu, ' ').trim();

// Forbidden: every code point the user cannot see or that changes how text is read, because an
// invisible character is a way to hide an instruction from the human but not from the model.
//  - Cc: C0/C1 controls, tab, CR, LF, NUL
//  - Cf: format characters: zero-width space/joiners, LRM/RLM/ALM, word joiner, BOM, soft hyphen,
//        bidi overrides/isolates ("Trojan source") and the Tag block U+E0000-E007F ("ASCII
//        smuggling": invisible text that LLMs read)
//  - Cs: lone surrogates, which are not valid text and break encoders
//  - Co: private use; Cn: unassigned and noncharacters (U+FFFE, U+FFFF...)
//  - Zl/Zp: Unicode line/paragraph separators (line breaks to many renderers and log viewers)
// Cost: emoji flags of subdivisions (England, Scotland) use tag characters and are rejected too.
// The zero-width joiner (U+200D) is the only Cf allowed: emoji sequences depend on it.
// Written with \p classes and escapes only, so no invisible character lives in this source file.
const FORBIDDEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}]/u;
const ZERO_WIDTH_JOINER = /\u200d/gu;

// Rejected before whitespace collapsing, otherwise a newline would be silently turned into a space
// and hide an attempt to inject a new line (e.g. a fake instruction) into a prompt or a log.
export const containsForbiddenControl = (value: string): boolean =>
  FORBIDDEN.test(value.replace(ZERO_WIDTH_JOINER, ''));
