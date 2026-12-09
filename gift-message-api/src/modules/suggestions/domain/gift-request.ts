import { ValidationError } from '../../../shared/errors/validation.error.js';
import {
  type GiftRequestInput,
  OCCASIONS,
  RELATIONSHIPS,
  TONES,
  type Tone,
} from './gift-request.types.js';
import { messageKey } from './message-key.js';

// Free text, when the user types something outside the lists.
// \p{M}: lower-casing can split a letter, as 'İ' becomes 'i' plus a mark.
const LABEL = /^(?=.*\p{L})[\p{L}\p{M}' -]{2,50}$/u;
const MAX_EXCLUDE = 6;
const MAX_EXCLUDE_LENGTH = 200;

export class GiftRequest {
  // Occasion and relationship: an id from the list, or normalized free text.
  private constructor(
    readonly occasion: string,
    readonly relationship: string,
    readonly tone: Tone,
    readonly exclude: readonly string[],
  ) {}

  static create(input: GiftRequestInput): GiftRequest {
    return new GiftRequest(
      parseLabel('occasion', OCCASIONS, input.occasion),
      parseLabel('relationship', RELATIONSHIPS, input.relationship),
      parseOneOf('tone', TONES, input.tone),
      checkExclude(input.exclude),
    );
  }

  get hasExclusions(): boolean {
    return this.exclude.length > 0;
  }

  cacheKey(promptVersion: string): string {
    return [promptVersion, this.occasion, this.relationship, this.tone].join(
      '|',
    );
  }

  excludes(text: string): boolean {
    const key = messageKey(text);
    return this.exclude.some((excluded) => messageKey(excluded) === key);
  }
}

// An id from the list, or free text that the rule accepts, normalized.
function parseLabel(
  field: string,
  ids: readonly string[],
  raw: string,
): string {
  const label = messageKey(raw.normalize('NFC'))
    // iOS keyboards type a curly apostrophe.
    .replaceAll('’', "'");
  if (!ids.includes(label) && !LABEL.test(label)) {
    throw new ValidationError(
      `${field} must be an id from the list or 2 to 50 letters, spaces, hyphens or apostrophes`,
    );
  }
  return label;
}

function parseOneOf<T extends string>(
  field: string,
  values: readonly T[],
  raw: string,
): T {
  const value = values.find((known) => known === raw);
  if (!value) {
    throw new ValidationError(`${field} must be one of ${values.join(', ')}`);
  }
  return value;
}

function checkExclude(exclude: readonly string[]): string[] {
  if (
    exclude.length > MAX_EXCLUDE ||
    exclude.some((text) => text.length > MAX_EXCLUDE_LENGTH)
  ) {
    throw new ValidationError(
      `exclude takes up to ${MAX_EXCLUDE} messages of up to ${MAX_EXCLUDE_LENGTH} characters`,
    );
  }
  return [...exclude];
}
