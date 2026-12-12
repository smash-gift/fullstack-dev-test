// The quota is monthly and the window is the calendar month in UTC (design #12): tenants share one
// reset instant, and it does not depend on the server's time zone.

/** `YYYY-MM` of `now` in UTC. */
export function monthKey(now: Date): string {
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${String(now.getUTCFullYear())}-${month}`;
}

/** First instant of the next UTC month. `Date.UTC` rolls month 12 over to January by itself. */
export function nextMonthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

/** Whole seconds until the quota resets, never below 1 (a `Retry-After: 0` invites a hot loop). */
export function secondsUntilNextMonth(now: Date): number {
  return Math.max(1, Math.ceil((nextMonthStart(now).getTime() - now.getTime()) / 1000));
}
