import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DependencyStatusReporter } from './dependency-status.js';

describe('DependencyStatusReporter', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const hang = () => new Promise<void>(() => undefined);

  it('reports up, down and unknown (no probe configured)', async () => {
    const reporter = new DependencyStatusReporter({
      probes: { redis: () => Promise.resolve(), firestore: () => Promise.reject(new Error('x')) },
    });
    const bare = new DependencyStatusReporter({ probes: {} });

    expect(await reporter.snapshot()).toEqual({ redis: 'up', firestore: 'down' });
    expect(await bare.snapshot()).toEqual({ redis: 'unknown', firestore: 'unknown' });
  });

  it('reports down when a probe hangs past the timeout, without waiting for it', async () => {
    const reporter = new DependencyStatusReporter({ probes: { redis: hang }, timeoutMs: 200 });

    const pending = reporter.snapshot();
    await vi.advanceTimersByTimeAsync(200);

    expect(await pending).toEqual({ redis: 'down', firestore: 'unknown' });
  });

  it('caches the result for the ttl and then probes again', async () => {
    const redis = vi.fn(() => Promise.resolve());
    const reporter = new DependencyStatusReporter({ probes: { redis }, ttlMs: 3000 });

    await reporter.snapshot();
    await reporter.snapshot();
    expect(redis).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(3001);
    await reporter.snapshot();
    expect(redis).toHaveBeenCalledTimes(2);
  });

  it('single-flights concurrent refreshes into one probe run', async () => {
    const redis = vi.fn(() => Promise.resolve());
    const reporter = new DependencyStatusReporter({ probes: { redis } });

    await Promise.all([reporter.snapshot(), reporter.snapshot(), reporter.snapshot()]);

    expect(redis).toHaveBeenCalledTimes(1);
  });
});
