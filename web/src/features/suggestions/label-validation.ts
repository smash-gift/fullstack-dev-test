// Mirrors backend domain/kind-input.ts + text.ts so the user sees the problem before submitting.
// The backend stays the authority (it re-validates); drift only costs a 400 with generic copy.
export const MAX_LABEL_LENGTH = 40;

const FORBIDDEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}]/u;
const ZERO_WIDTH_JOINER = /\u200d/gu;
const PROMPT_DELIMITERS = /[<>{}`]|"""/u;

/**
 * The canonical form the backend stores: NFKC, then whitespace collapsed. Validating and sending
 * this exact string means "what was checked is what is sent".
 */
export function normaliseLabel(raw: string): string {
  return raw.normalize('NFKC').replace(/\s+/gu, ' ').trim();
}

/** Length as the backend counts it: code points of the normalised form. */
export function labelLength(raw: string): number {
  return Array.from(normaliseLabel(raw)).length;
}

/** Returns the message to show, or null when the label is acceptable. */
export function validateLabel(raw: string): string | null {
  const normalised = raw.normalize('NFKC');
  // Before collapsing whitespace, like the backend: a newline must not pass as a space.
  if (FORBIDDEN.test(normalised.replace(ZERO_WIDTH_JOINER, ''))) {
    return 'Remove line breaks and invisible characters.';
  }
  const label = normaliseLabel(raw);
  const length = Array.from(label).length;
  if (length < 1) return 'Describe it in 1 to 40 characters.';
  if (length > MAX_LABEL_LENGTH) return `Use at most ${String(MAX_LABEL_LENGTH)} characters.`;
  if (PROMPT_DELIMITERS.test(label)) return 'Remove the characters < > { } ` and """.';
  return null;
}
