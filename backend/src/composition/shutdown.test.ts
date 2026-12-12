import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReadinessState } from '../modules/health/index.js';
import { createShutdown } from './shutdown.js';

describe('createShutdown', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function setup(close: () => Promise<void> = () => Promise.resolve()) {
    const readiness = new ReadinessState();
    const exit = vi.fn();
    const closeSpy = vi.fn(close);
    const log = { info: vi.fn(), error: vi.fn() };
    const shutdown = createShutdown({
      app: { close: closeSpy },
      readiness,
      drainMs: 5000,
      timeoutMs: 10_000,
      exit,
      log,
    });
    return { readiness, exit, closeSpy, shutdown, log };
  }

  it('marks not-ready at once, closes after the drain delay, then exits 0', async () => {
    const { readiness, exit, closeSpy, shutdown } = setup();

    shutdown('SIGTERM');

    expect(readiness.isShuttingDown).toBe(true);
    await vi.advanceTimersByTimeAsync(4999);
    expect(closeSpy).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('force-exits 1 when close hangs past drain + timeout', async () => {
    const { exit, shutdown } = setup(() => new Promise<void>(() => undefined));

    shutdown('SIGTERM');
    await vi.advanceTimersByTimeAsync(14_999);
    expect(exit).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('exits 1 when close rejects', async () => {
    const { exit, shutdown } = setup(() => Promise.reject(new Error('boom')));

    shutdown('SIGTERM');
    await vi.advanceTimersByTimeAsync(5000);

    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('runs one shutdown for repeated signals', async () => {
    const { exit, closeSpy, shutdown } = setup();

    shutdown('SIGTERM');
    shutdown('SIGINT');
    shutdown('SIGTERM');
    await vi.advanceTimersByTimeAsync(20_000);

    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledExactlyOnceWith(0);
  });

  it('exits at once on a second SIGINT during the drain (dev convenience)', () => {
    const { exit, shutdown } = setup();

    shutdown('SIGINT');
    shutdown('SIGINT');

    // The real exit ends the process, so the pending close timer never fires.
    expect(exit).toHaveBeenCalledExactlyOnceWith(130);
  });

  it('does not treat a repeated SIGTERM as an escape hatch', () => {
    const { exit, shutdown } = setup();

    shutdown('SIGTERM');
    shutdown('SIGTERM');

    expect(exit).not.toHaveBeenCalled();
  });

  it('logs the name of the close error, not its message', async () => {
    const { shutdown, log } = setup(() => Promise.reject(new TypeError('secret url')));

    shutdown('SIGTERM');
    await vi.advanceTimersByTimeAsync(5000);

    const logged = log.error.mock.calls.flat().join(' ');
    expect(logged).toContain('TypeError');
    expect(logged).not.toContain('secret url');
  });
});
