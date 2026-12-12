import { execFileSync } from 'node:child_process';
import type { Redis } from 'ioredis';
import { RedisContainer } from '@testcontainers/redis';
import type { StartedRedisContainer } from '@testcontainers/redis';

// Pinned to an exact patch tag: tests must not drift with a moving tag (a digest would be stricter).
const REDIS_IMAGE = 'redis:7.4.2-alpine';

// Starts a throwaway Redis. A missing Docker is reported as a plain, actionable error instead of
// a Testcontainers stack trace, so a developer without Docker knows what to do.
export async function startRedis(): Promise<StartedRedisContainer> {
  try {
    return await new RedisContainer(REDIS_IMAGE).start();
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown error';
    throw new Error(
      `Redis integration tests need a running Docker daemon (Testcontainers): ${reason}`,
      { cause: error },
    );
  }
}

// With enableOfflineQueue off, a command sent before the socket is ready rejects. Tests that mean
// to exercise a healthy Redis therefore wait for the connection first.
export async function waitUntilReady(client: Redis): Promise<void> {
  if (client.status === 'ready') return;
  await new Promise<void>((resolve, reject) => {
    client.once('ready', resolve);
    client.once('end', () => {
      reject(new Error('Redis connection ended before it was ready'));
    });
  });
}

// A paused container keeps the TCP connection open but answers nothing: the "hung Redis" case,
// which only `commandTimeout` can turn into a failure (a refused port fails on its own).
export function setContainerPaused(container: StartedRedisContainer, paused: boolean): void {
  execFileSync('docker', [paused ? 'pause' : 'unpause', container.getId()], { stdio: 'ignore' });
}
