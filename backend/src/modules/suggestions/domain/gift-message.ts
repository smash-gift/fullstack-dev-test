import { err, ok, validationError } from '../../shared/kernel/index.js';
import type { Result, ValidationError } from '../../shared/kernel/index.js';
import { codePointLength, collapseWhitespace, containsForbiddenControl } from './text.js';

export const MAX_MESSAGE_LENGTH = 240;

// Text only on purpose: ids and ordering labels belong to the presentation layer.
// Unlike prompt labels, `< > { }` are allowed here: this is model output shown to a user, not
// something spliced into a prompt. Escaping on render is the UI's job.
export class GiftMessage {
  private constructor(readonly text: string) {
    Object.freeze(this);
  }

  // A message is a single paragraph: line breaks are rejected rather than repaired, so the
  // application layer decides whether a multi-line model answer is retried or discarded.
  static create(input: unknown): Result<GiftMessage, ValidationError> {
    if (typeof input !== 'string') {
      return err(validationError('giftMessage', 'must be a string'));
    }
    // NFC (not NFKC: the text is shown to the user, so we only unify canonically equivalent
    // forms, e.g. "e" + combining acute vs precomposed "é") so duplicates are detected reliably.
    const normalised = input.normalize('NFC');
    if (containsForbiddenControl(normalised)) {
      return err(
        validationError('giftMessage', 'must be a single paragraph without control characters'),
      );
    }
    const text = collapseWhitespace(normalised);
    const length = codePointLength(text);
    if (length < 1 || length > MAX_MESSAGE_LENGTH) {
      return err(
        validationError('giftMessage', `must have 1 to ${String(MAX_MESSAGE_LENGTH)} characters`),
      );
    }
    return ok(new GiftMessage(text));
  }

  equals(other: GiftMessage): boolean {
    return this.text === other.text;
  }

  // Looser comparison used to detect near-duplicate suggestions (case-insensitive).
  sameContentAs(other: GiftMessage): boolean {
    return this.text.toLowerCase() === other.text.toLowerCase();
  }
}
