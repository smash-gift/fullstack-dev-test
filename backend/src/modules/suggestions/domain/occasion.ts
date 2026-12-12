import { ok } from '../../shared/kernel/index.js';
import type { Result, ValidationError } from '../../shared/kernel/index.js';
import { parseKindInput } from './kind-input.js';

export const OCCASION_KINDS = [
  'birthday',
  'anniversary',
  'wedding',
  'graduation',
  'new-baby',
  'thank-you',
  'congratulations',
  'get-well',
  'holiday',
  'other',
] as const;

export type OccasionKind = (typeof OCCASION_KINDS)[number];

export class Occasion {
  private constructor(
    readonly kind: OccasionKind,
    readonly label: string | undefined,
  ) {
    // Frozen so the value object cannot be mutated even through casts or from plain JS.
    Object.freeze(this);
  }

  static create(input: unknown): Result<Occasion, ValidationError> {
    const parsed = parseKindInput(input, OCCASION_KINDS, 'occasion');
    return parsed.ok ? ok(new Occasion(parsed.value.kind, parsed.value.label)) : parsed;
  }

  equals(other: Occasion): boolean {
    return this.kind === other.kind && this.label === other.label;
  }

  // Text the prompt builder can embed: the label for "other", the kind name otherwise.
  describe(): string {
    return this.label ?? this.kind;
  }
}
