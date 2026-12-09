import { ValidationError } from '../../../shared/errors/validation.error.js';
import {
  type GiftRequestInput,
  type Tone,
  TONES,
} from './gift-request.types.js';
import { messageKey } from './message-key.js';

// \p{M}: lower-casing can split a letter, as 'İ' becomes 'i' plus a mark.
const LABEL = /^(?=.*\p{L})[\p{L}\p{M}' -]{2,50}$/u;
const MAX_EXCLUDE = 6;
const MAX_EXCLUDE_LENGTH = 200;

export class GiftRequest {
  private constructor(
    readonly occasion: string,
    readonly relationship: string,
    readonly tone: Tone,
    readonly exclude: readonly string[],
  ) {}

  static create(input: GiftRequestInput): GiftRequest {
    return new GiftRequest(
      normalizeLabel('occasion', input.occasion),
      normalizeLabel('relationship', input.relationship),
      parseTone(input.tone),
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

function normalizeLabel(field: string, raw: string): string {
  const label = messageKey(raw.normalize('NFC'))
    // iOS keyboards type a curly apostrophe.
    .replaceAll('’', "'");
  if (!LABEL.test(label)) {
    throw new ValidationError(
      `${field} must be 2 to 50 letters, spaces, hyphens or apostrophes`,
    );
  }
  return label;
}

function parseTone(raw: string): Tone {
  const tone = TONES.find((known) => known === raw);
  if (!tone) {
    throw new ValidationError('tone must be heartfelt, formal or funny');
  }
  return tone;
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
