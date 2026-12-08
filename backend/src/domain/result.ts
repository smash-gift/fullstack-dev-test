/** Expected failures travel as values; exceptions are reserved for bugs (SPEC §5). */
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
