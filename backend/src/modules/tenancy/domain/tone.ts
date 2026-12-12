import { ok } from '../../shared/kernel/index.js';
import type { Result, ValidationError } from '../../shared/kernel/index.js';
import { parseSafeText } from './safe-text.js';

export const MAX_TONE_LENGTH = 40;

// The tenant's default tone ("warm", "formal"...). Free text rather than an enum because tenants
// pick their own; it still goes through the prompt-safety rules.
export class Tone {
  private constructor(readonly value: string) {
    Object.freeze(this);
  }

  static create(input: unknown): Result<Tone, ValidationError> {
    const text = parseSafeText('defaultTone', input, MAX_TONE_LENGTH);
    return text.ok ? ok(new Tone(text.value)) : text;
  }

  equals(other: Tone): boolean {
    return this.value === other.value;
  }
}
