import { err, ok } from './result.js';
import type { Result } from './result.js';
import { validationError } from './validation-error.js';
import type { ValidationError } from './validation-error.js';

// Lowercase alphanumerics and hyphens only: the id comes from an auth claim and is used as a
// Firestore path segment, so a "/" or ".." in it must never be able to alter the path.
const TENANT_ID_PATTERN = /^[a-z0-9-]{1,40}$/;

export class TenantId {
  // A real private field makes the type nominal: an object that merely has `value` and `equals`
  // does not type-check as a TenantId, so only create() (which validates) can produce one.
  readonly #brand = 'TenantId';

  private constructor(readonly value: string) {
    Object.freeze(this);
  }

  static create(input: unknown): Result<TenantId, ValidationError> {
    if (typeof input === 'string' && TENANT_ID_PATTERN.test(input)) {
      return ok(new TenantId(input));
    }
    // Fixed message: the rejected value is never echoed (it ends up in logs and HTTP bodies).
    return err(validationError('tenantId', 'must be 1 to 40 characters: a-z, 0-9 or hyphen'));
  }

  equals(other: TenantId): boolean {
    // `#brand in` also rejects a lookalike that slipped through a cast.
    return #brand in other && this.value === other.value;
  }
}
