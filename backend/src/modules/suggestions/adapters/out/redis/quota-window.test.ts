import { describe, expect, it } from 'vitest';
import { monthKey, nextMonthStart, secondsUntilNextMonth } from './quota-window.js';

describe('quota window (UTC calendar month)', () => {
  it('formats the month with a zero-padded number', () => {
    expect(monthKey(new Date('2026-03-15T10:00:00Z'))).toBe('2026-03');
    expect(monthKey(new Date('2026-12-31T23:59:59Z'))).toBe('2026-12');
  });

  it('uses UTC, not local time, at the boundary', () => {
    expect(monthKey(new Date('2026-04-30T23:59:59.999Z'))).toBe('2026-04');
    expect(monthKey(new Date('2026-05-01T00:00:00.000Z'))).toBe('2026-05');
  });

  it('rolls December over to January of the next year', () => {
    expect(nextMonthStart(new Date('2026-12-10T12:00:00Z')).toISOString()).toBe(
      '2027-01-01T00:00:00.000Z',
    );
  });

  it('counts seconds to the next month and never returns less than 1', () => {
    expect(secondsUntilNextMonth(new Date('2026-12-31T23:00:00Z'))).toBe(3600);
    expect(secondsUntilNextMonth(new Date('2026-12-31T23:59:59.999Z'))).toBe(1);
  });

  it('handles February in a leap year', () => {
    expect(nextMonthStart(new Date('2028-02-10T00:00:00Z')).toISOString()).toBe(
      '2028-03-01T00:00:00.000Z',
    );
  });
});
