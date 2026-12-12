// Test-only helpers (not exported by the module). They turn the Result into the value or the error
// so tests read linearly and fail with a useful message when the expectation about ok/err is wrong.
import type { Result } from '../../shared/kernel/index.js';

export const unwrap = <T, E>(r: Result<T, E>): T => {
  if (!r.ok) throw new Error(`expected ok, got ${JSON.stringify(r.error)}`);
  return r.value;
};

export const unwrapErr = <T, E>(r: Result<T, E>): E => {
  if (r.ok) throw new Error('expected err, got ok');
  return r.error;
};

// Marker planted in rejected inputs: error values end up in logs and HTTP bodies, so they must
// describe the rule that failed, never echo what the caller sent.
export const SENTINEL = 'SECRET-xyz';
