export type GuardrailViolation =
  'count' | 'length' | 'placeholder' | 'url' | 'duplicate' | 'excluded';

export type GuardrailResult =
  { ok: true } | { ok: false; reason: GuardrailViolation };
