import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DependencyStatusReporter, ReadinessState } from '../../../index.js';
import type { DependencyProbes } from '../../../index.js';
import { healthRoutes } from './health-routes.js';

describe('health routes', () => {
  let app = Fastify();
  // A closed Fastify instance cannot be reused, so every test gets a fresh one.
  beforeEach(() => {
    app = Fastify();
  });
  afterEach(async () => {
    await app.close();
  });

  async function setup(probes: DependencyProbes = {}, timeoutMs = 50) {
    const readiness = new ReadinessState();
    await app.register(healthRoutes, {
      replicaId: 'replica-a',
      readiness,
      dependencies: new DependencyStatusReporter({ probes, timeoutMs }),
    });
    return readiness;
  }

  it('GET /health/live returns 200 with the replica id', async () => {
    await setup();

    const response = await app.inject({ method: 'GET', url: '/health/live' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok', replicaId: 'replica-a' });
  });

  it('GET /health/ready returns 200 with the dependency status in the body', async () => {
    await setup({ redis: () => Promise.resolve() });

    const response = await app.inject({ method: 'GET', url: '/health/ready' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      status: 'ready',
      replicaId: 'replica-a',
      dependencies: { redis: 'up', firestore: 'unknown' },
    });
  });

  it('stays 200 with redis down when the probe rejects', async () => {
    await setup({ redis: () => Promise.reject(new Error('ECONNREFUSED')) });

    const response = await app.inject({ method: 'GET', url: '/health/ready' });

    expect(response.statusCode).toBe(200);
    expect(response.json<{ dependencies: { redis: string } }>().dependencies.redis).toBe('down');
  });

  it('stays 200 with redis down when the probe hangs, once the timeout elapses', async () => {
    vi.useFakeTimers();
    try {
      await setup({ redis: () => new Promise<void>(() => undefined) }, 50);

      const pending = app.inject({ method: 'GET', url: '/health/ready' });
      await vi.advanceTimersByTimeAsync(50);
      const response = await pending;

      expect(response.statusCode).toBe(200);
      expect(response.json<{ dependencies: { redis: string } }>().dependencies.redis).toBe('down');
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not probe dependencies when answering 503', async () => {
    const redis = vi.fn(() => Promise.resolve());
    const readiness = await setup({ redis });
    readiness.beginShutdown();

    const response = await app.inject({ method: 'GET', url: '/health/ready' });

    expect(response.statusCode).toBe(503);
    expect(redis).not.toHaveBeenCalled();
  });

  it('returns 503 shutting_down after shutdown begins, while live stays 200', async () => {
    const readiness = await setup({ redis: () => Promise.resolve() });
    readiness.beginShutdown();

    const ready = await app.inject({ method: 'GET', url: '/health/ready' });
    const live = await app.inject({ method: 'GET', url: '/health/live' });

    expect(ready.statusCode).toBe(503);
    expect(ready.json()).toEqual({ status: 'shutting_down', replicaId: 'replica-a' });
    expect(live.statusCode).toBe(200);
  });
});
