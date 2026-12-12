import { describe, expect, it } from 'vitest';
import { err, isErr, isOk, ok } from './result.js';

describe('Result', () => {
  it('wraps a success value', () => {
    const r = ok(42);
    expect(r).toEqual({ ok: true, value: 42 });
    expect(isOk(r)).toBe(true);
    expect(isErr(r)).toBe(false);
  });

  it('wraps an error without throwing', () => {
    const r = err('boom');
    expect(r).toEqual({ ok: false, error: 'boom' });
    expect(isOk(r)).toBe(false);
    expect(isErr(r)).toBe(true);
  });
});
