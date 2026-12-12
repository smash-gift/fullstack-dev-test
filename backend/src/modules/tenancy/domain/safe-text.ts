import { err, ok, validationError } from '../../shared/kernel/index.js';
import type { Result, ValidationError } from '../../shared/kernel/index.js';

// Tenant-authored text (brand voice, tone, name) is later pasted into the Gemini prompt, so it gets
// the same hygiene as the free-text labels in `suggestions`. The rules are mirrored here instead of
// imported because modules only talk through their public API and tenancy must not depend on
// suggestions. Keep the two in sync when one changes.

// Characters that delimit or structure a prompt: tags, template/JSON braces, code fences, `"""`.
const PROMPT_DELIMITERS = /[<>{}`]|"""/u;
// Invisible or line-breaking code points (controls, format chars, surrogates, private use,
// unassigned, line/paragraph separators); the zero-width joiner stays allowed for emoji.
const FORBIDDEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}]/u;
const ZERO_WIDTH_JOINER = /\u200d/gu;

export const codePointLength = (value: string): number => Array.from(value).length;

export const parseSafeText = (
  field: string,
  input: unknown,
  maxLength: number,
): Result<string, ValidationError> => {
  if (typeof input !== 'string') return err(validationError(field, 'must be a string'));
  // NFKC first so fullwidth lookalikes of the delimiters are caught; what we validate is what we
  // store.
  const normalised = input.normalize('NFKC');
  // Rejected before collapsing whitespace, otherwise a newline would become a space and hide an
  // attempt to start a new prompt line.
  if (FORBIDDEN.test(normalised.replace(ZERO_WIDTH_JOINER, ''))) {
    return err(
      validationError(field, 'must not contain control, invisible or line-break characters'),
    );
  }
  const text = normalised.replace(/\s+/gu, ' ').trim();
  const length = codePointLength(text);
  if (length < 1 || length > maxLength) {
    return err(validationError(field, `must have 1 to ${String(maxLength)} characters`));
  }
  if (PROMPT_DELIMITERS.test(text)) {
    return err(validationError(field, 'must not contain < > { } ` or """'));
  }
  // Fixed messages: the rejected value is never echoed (it can reach logs and HTTP bodies).
  return ok(text);
};
