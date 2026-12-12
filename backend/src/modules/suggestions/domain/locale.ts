import { err, ok, validationError } from '../../shared/kernel/index.js';
import type { Result, ValidationError } from '../../shared/kernel/index.js';

export const LOCALES = ['en', 'pt-BR', 'es'] as const;
export type LocaleCode = (typeof LOCALES)[number];

export class Locale {
  private constructor(readonly value: LocaleCode) {
    Object.freeze(this);
  }

  // Case-insensitive input ("pt-br") is mapped to the canonical BCP 47 spelling so the rest of the
  // system (prompt, cache key, API) only ever sees one form.
  static create(input: unknown): Result<Locale, ValidationError> {
    if (typeof input === 'string') {
      const wanted = input.trim().toLowerCase();
      const match = LOCALES.find((l) => l.toLowerCase() === wanted);
      if (match !== undefined) return ok(new Locale(match));
    }
    return err(validationError('locale', `must be one of: ${LOCALES.join(', ')}`));
  }

  equals(other: Locale): boolean {
    return this.value === other.value;
  }
}
