import type { FastifyBaseLogger } from 'fastify';
import { describe, expect, it, vi } from 'vitest';

// Only the process-level clients are faked: the point is what createContainer does with the Redis
// client it opened when a later step throws.
const { redis } = vi.hoisted(() => ({
  redis: {
    on: vi.fn(),
    quit: vi.fn(() => Promise.resolve('OK')),
    disconnect: vi.fn(),
    ping: vi.fn(),
    defineCommand: vi.fn(),
  },
}));
vi.mock('../modules/shared/platform/redis.js', () => ({ createRedisClient: () => redis }));
vi.mock('../modules/shared/platform/firebase-admin.js', () => ({
  getFirestoreClient: () => ({}),
  getAuthClient: () => ({}),
  closeFirebaseClients: () => Promise.resolve(),
}));

import { loadConfig } from '../modules/shared/platform/config.js';
import { createContainer } from './container.js';

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as unknown as FastifyBaseLogger;
const config = loadConfig({
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  GEMINI_API_KEY: 'not-a-real-key',
  LOG_LEVEL: 'silent',
});

describe('createContainer', () => {
  it('closes the Redis client it opened when a later step throws, and rethrows', () => {
    const createModels = () => {
      throw new Error('sdk init failed');
    };

    expect(() => createContainer(config, log, { createModels })).toThrow('sdk init failed');

    expect(redis.quit).toHaveBeenCalledTimes(1);
  });

  it('exposes one Redis client for every consumer', () => {
    redis.quit.mockClear();
    const container = createContainer(config, log, {
      createModels: () => ({ generateContent: vi.fn() }),
    });

    expect(container.redis).toBe(redis);
    expect(redis.defineCommand).toHaveBeenCalled();
  });
});
