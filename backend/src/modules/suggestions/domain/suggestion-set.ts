import { err, ok, validationError } from '../../shared/kernel/index.js';
import type { Result, ValidationError } from '../../shared/kernel/index.js';
import { GiftMessage } from './gift-message.js';

export const MIN_SUGGESTIONS = 2;
export const MAX_SUGGESTIONS = 3;

// Value object: the per-message length cap lives in GiftMessage; this one enforces the set-level
// rules. The `instanceof` check trusts GiftMessage's private constructor: a forged
// `Object.create(GiftMessage.prototype)` would pass it, but only code in this repository can build
// one, so it is a programming error and not an input to defend against.
export class SuggestionSet {
  private constructor(readonly items: readonly GiftMessage[]) {
    Object.freeze(this.items);
    Object.freeze(this);
  }

  static create(input: unknown): Result<SuggestionSet, ValidationError> {
    if (!Array.isArray(input) || !input.every((m): m is GiftMessage => m instanceof GiftMessage)) {
      return err(validationError('suggestions', 'must be a list of gift messages'));
    }
    if (input.length < MIN_SUGGESTIONS || input.length > MAX_SUGGESTIONS) {
      return err(
        validationError(
          'suggestions',
          `must contain ${String(MIN_SUGGESTIONS)} to ${String(MAX_SUGGESTIONS)} messages`,
        ),
      );
    }
    const hasDuplicate = input.some((m, i) => input.slice(0, i).some((p) => p.sameContentAs(m)));
    if (hasDuplicate) {
      return err(validationError('suggestions', 'must not contain duplicate messages'));
    }
    // Copy: later changes to the caller's array must not leak into the value object.
    return ok(new SuggestionSet([...input]));
  }

  get size(): number {
    return this.items.length;
  }

  equals(other: SuggestionSet): boolean {
    return (
      this.size === other.size && this.items.every((m, i) => other.items.at(i)?.equals(m) === true)
    );
  }
}
