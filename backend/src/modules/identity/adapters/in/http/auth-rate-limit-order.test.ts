import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { err } from '../../../../shared/kernel/index.js';
import { envelopeErrorHandler } from '../../../../shared/platform/http-error.js';
import { rateLimitPlugin } from '../../../../shared/platform/http/rate-limit-plugin.js';
import { authPlugin } from './auth-plugin.js';

// onRequest hooks run in registration order, so the rate limit plugin has to come BEFORE the auth
// plugin: otherwise an unauthenticated flood is never IP-limited and every request costs a
// Firebase verification. Real authPlugin here, a counting fake verifier behind it.
describe('rate limit before auth', () => {
  let app: FastifyInstance;
  const execute = vi.fn();

  async function build(order: 'rate-first' | 'auth-first') {
    app = Fastify();
    app.setErrorHandler(envelopeErrorHandler);
    const register = async (name: 'rate' | 'auth') => {
      if (name === 'rate') await app.register(rateLimitPlugin, { ipMax: 2 });
      else await app.register(authPlugin, { authenticate: { execute } });
    };
    for (const name of order === 'rate-first'
      ? (['rate', 'auth'] as const)
      : (['auth', 'rate'] as const)) {
      await register(name);
    }
    app.post('/v1/suggestions', () => ({ ok: true }));
    await app.ready();
  }
  const post = () =>
    app.inject({ method: 'POST', url: '/v1/suggestions', payload: {}, remoteAddress: '10.0.0.1' });

  afterEach(async () => {
    execute.mockReset();
    await app.close();
  });

  it('answers 429 without calling the verifier once the IP is over the limit', async () => {
    execute.mockResolvedValue(err({ code: 'unauthenticated' }));
    await build('rate-first');

    expect((await post()).statusCode).toBe(401);
    expect((await post()).statusCode).toBe(401);
    const blocked = await post();

    expect(blocked.statusCode).toBe(429);
    expect(execute).toHaveBeenCalledTimes(2);
  });
});
