import { describe, expect, it, vi } from 'vitest';
import { createRedisErrorLogger } from './redis-error-logger.js';

describe('createRedisErrorLogger', () => {
  it('logs name and code once per interval, never the message', () => {
    let now = 0;
    const warn = vi.fn();
    const onError = createRedisErrorLogger({ warn }, { intervalMs: 10_000, now: () => now });

    onError({ name: 'Error', code: 'ECONNREFUSED' });
    now = 9999;
    onError({ name: 'Error', code: 'ECONNREFUSED' });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      { event: 'redis_error', name: 'Error', code: 'ECONNREFUSED' },
      expect.any(String),
    );

    now = 10_000;
    onError({ name: 'Error' });
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenLastCalledWith(
      { event: 'redis_error', name: 'Error' },
      expect.any(String),
    );
  });
});
