import type { NextFunction, Request, RequestHandler, Response } from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Fixed-window rate limiter keyed by client IP.
 * In-memory on purpose: good enough for a single local instance, and documented
 * as not suitable for a multi-instance production deployment.
 */
export function createRateLimiter(options: { windowMs: number; max: number }): RequestHandler {
  const buckets = new Map<string, Bucket>();
  let requestsSinceSweep = 0;

  function sweep(now: number): void {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }

  return function rateLimit(req: Request, res: Response, next: NextFunction): void {
    if (options.max <= 0) {
      next();
      return;
    }

    const now = Date.now();

    // Keep the map from growing forever with one entry per client IP.
    requestsSinceSweep += 1;
    if (requestsSinceSweep >= 1000) {
      requestsSinceSweep = 0;
      sweep(now);
    }
    const key = req.ip ?? 'unknown';
    const bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    bucket.count += 1;

    if (bucket.count > options.max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: `Too many requests. Try again in ${retryAfterSeconds} second(s).`,
        },
      });
      return;
    }

    next();
  };
}
