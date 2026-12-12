import { err, ok, validationError } from '../../shared/kernel/index.js';
import type { Result, ValidationError } from '../../shared/kernel/index.js';
import { codePointLength, collapseWhitespace, containsForbiddenControl } from './text.js';

export const MAX_LABEL_LENGTH = 40;

// Free-text labels end up inside the Gemini prompt, so this is the first prompt-injection barrier.
// We block the characters that typically delimit or structure a prompt (XML/HTML-like tags `< >`,
// template/JSON braces `{ }`, markdown code fences with backticks, and the `"""` block quote) so a
// label cannot close a section and open its own. Letters, digits, punctuation, accents, emoji and
// single quotes stay allowed because real labels ("Mother's Day", "Bar mitzvah", "Formatura")
// need them. This is hygiene, not the only defence: the prompt builder still fences user data.
// The check runs on the NFKC form (see below), so fullwidth lookalikes are caught as well.
const PROMPT_DELIMITERS = /[<>{}`]|"""/u;

export interface ParsedKind<K extends string> {
  readonly kind: K;
  readonly label: string | undefined;
}

// Only plain data objects are accepted: a class instance, a Proxy or an object inheriting `kind`
// could answer differently each time it is read (or throw), which defeats validate-then-use.
const isPlainObject = (value: unknown): value is object => {
  if (typeof value !== 'object' || value === null) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

// Each property is read exactly once into a local; later code only sees the local, so a getter
// cannot return a valid value to the check and a different one to the consumer.
function readInput(input: unknown): { kind: unknown; label: unknown } | undefined {
  try {
    if (!isPlainObject(input)) return undefined;
    const kind: unknown = Object.hasOwn(input, 'kind')
      ? (input as { kind: unknown }).kind
      : undefined;
    const label: unknown = Object.hasOwn(input, 'label')
      ? (input as { label: unknown }).label
      : undefined;
    return { kind, label };
  } catch {
    // A throwing getter/Proxy trap is hostile input, not a bug here. The thrown value is dropped
    // on purpose: it may contain caller data we do not want in logs.
    return undefined;
  }
}

// Shared by Occasion and Relationship: both are "a known kind, or `other` plus a free label".
export function parseKindInput<K extends string>(
  input: unknown,
  kinds: readonly K[],
  field: string,
): Result<ParsedKind<K>, ValidationError> {
  const read = readInput(input);
  if (read === undefined) {
    return err(validationError(field, 'must be a plain object with a kind'));
  }
  const kind = kinds.find((k) => k === read.kind);
  if (kind === undefined) {
    return err(validationError(`${field}.kind`, `must be one of: ${kinds.join(', ')}`));
  }
  const rawLabel = read.label;
  if (kind !== 'other') {
    return rawLabel === undefined
      ? ok({ kind, label: undefined })
      : err(validationError(`${field}.label`, 'is only allowed when kind is "other"'));
  }
  if (typeof rawLabel !== 'string') {
    return err(validationError(`${field}.label`, 'is required when kind is "other"'));
  }
  // NFKC folds compatibility lookalikes (fullwidth "<", "{", quotes...) into their ASCII forms
  // before any check, and the stored label is that form: what we validated is what we keep.
  const normalised = rawLabel.normalize('NFKC');
  // Control characters are rejected before collapsing whitespace, otherwise a newline would be
  // turned into a space and hide an attempt to start a new line in the prompt.
  if (containsForbiddenControl(normalised)) {
    return err(
      validationError(
        `${field}.label`,
        'must not contain control, invisible or line-break characters',
      ),
    );
  }
  const label = collapseWhitespace(normalised);
  const length = codePointLength(label);
  if (length < 1 || length > MAX_LABEL_LENGTH) {
    return err(
      validationError(`${field}.label`, `must have 1 to ${String(MAX_LABEL_LENGTH)} characters`),
    );
  }
  if (PROMPT_DELIMITERS.test(label)) {
    return err(validationError(`${field}.label`, 'must not contain < > { } ` or """'));
  }
  return ok({ kind, label });
}
