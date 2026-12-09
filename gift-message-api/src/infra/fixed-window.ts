export interface RateLimitSettings {
  max: number;
  windowSeconds: number;
}

export function fixedWindow(now: number, windowSeconds: number) {
  const windowMs = windowSeconds * 1000;
  const index = Math.floor(now / windowMs);
  const endsAt = (index + 1) * windowMs;
  return {
    index,
    endsAt,
    retryAfterSeconds: Math.ceil((endsAt - now) / 1000),
  };
}
