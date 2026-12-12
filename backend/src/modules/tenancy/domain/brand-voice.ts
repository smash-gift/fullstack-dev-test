import { ok } from '../../shared/kernel/index.js';
import type { Result, ValidationError } from '../../shared/kernel/index.js';
import { parseSafeText } from './safe-text.js';

// A few sentences describing how the brand writes. Generous enough for a real style note, bounded
// so a tenant cannot inflate every prompt (and its token cost).
export const MAX_BRAND_VOICE_LENGTH = 500;

// Lives only in tenancy: the single owner of "how this brand sounds" (design decision 8).
export class BrandVoice {
  private constructor(readonly value: string) {
    Object.freeze(this);
  }

  static create(input: unknown): Result<BrandVoice, ValidationError> {
    const text = parseSafeText('brandVoice', input, MAX_BRAND_VOICE_LENGTH);
    return text.ok ? ok(new BrandVoice(text.value)) : text;
  }

  equals(other: BrandVoice): boolean {
    return this.value === other.value;
  }
}
