import { err, ok, validationError } from '../../shared/kernel/index.js';
import type { Result, ValidationError } from '../../shared/kernel/index.js';

// Same set `suggestions` supports, redefined so tenancy does not import it. A locale added there
// but not here fails loudly at the composition root's mapping (type error), not silently.
export const TENANT_LOCALES = ['en', 'pt-BR', 'es'] as const;
export type TenantLocaleCode = (typeof TENANT_LOCALES)[number];

export class TenantLocale {
  private constructor(readonly value: TenantLocaleCode) {
    Object.freeze(this);
  }

  // Strict, unlike a request locale: this comes from our own seed/provisioning, so a wrong
  // spelling is a data bug to surface, not input to be forgiven.
  static create(input: unknown): Result<TenantLocale, ValidationError> {
    const match = TENANT_LOCALES.find((l) => l === input);
    return match === undefined
      ? err(validationError('defaultLocale', `must be one of: ${TENANT_LOCALES.join(', ')}`))
      : ok(new TenantLocale(match));
  }

  equals(other: TenantLocale): boolean {
    return this.value === other.value;
  }
}
