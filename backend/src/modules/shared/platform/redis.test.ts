import { describe, expect, it } from 'vitest';
import { createRedisClient } from './redis.js';

describe('createRedisClient', () => {
  it('reports connection errors by name and code, never by message or URL', async () => {
    const seen: unknown[] = [];
    const client = createRedisClient(
      { REDIS_URL: 'redis://:SECRET-pass@127.0.0.1:1' },
      {
        onError: (details) => {
          seen.push(details);
        },
      },
    );
    await new Promise<void>((resolve) =>
      client.once('error', () => {
        resolve();
      }),
    );
    client.disconnect();
    expect(seen[0]).toMatchObject({ code: 'ECONNREFUSED' });
    expect(JSON.stringify(seen)).not.toContain('SECRET');
  });
});
