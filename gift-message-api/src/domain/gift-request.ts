import { ValidationError } from './errors.js';

const TONES = ['heartfelt', 'formal', 'funny'] as const;
export type Tone = (typeof TONES)[number];

export interface GiftRequestInput {
  occasion: string;
  relationship: string;
  tone: string;
  exclude: readonly string[];
}

// \p{M}: lower-casing can split a letter, as 'İ' becomes 'i' plus a mark.
const LABEL = /^(?=.*\p{L})[\p{L}\p{M}' -]{2,50}$/u;
const MAX_EXCLUDE = 6;
const MAX_EXCLUDE_LENGTH = 200;

export const messageKey = (text: string) =>
  text.trim().replace(/\s+/g, ' ').toLowerCase();

export class GiftRequest {
  private constructor(
    readonly occasion: string,
    readonly relationship: string,
    readonly tone: Tone,
    readonly exclude: readonly string[],
  ) {}

  static create(input: GiftRequestInput): GiftRequest {
    const tone = TONES.find((known) => known === input.tone);
    if (!tone) {
      throw new ValidationError('tone must be heartfelt, formal or funny');
    }
    if (
      input.exclude.length > MAX_EXCLUDE ||
      input.exclude.some((text) => text.length > MAX_EXCLUDE_LENGTH)
    ) {
      throw new ValidationError(
        `exclude takes up to ${MAX_EXCLUDE} messages of up to ${MAX_EXCLUDE_LENGTH} characters`,
      );
    }

    return new GiftRequest(
      normalizeLabel('occasion', input.occasion),
      normalizeLabel('relationship', input.relationship),
      tone,
      [...input.exclude],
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
