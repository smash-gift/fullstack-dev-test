import { afterEach, describe, expect, it, vi } from 'vitest';
import { TenantId } from '../../../../shared/kernel/index.js';
import { Locale, Occasion, Relationship } from '../../../domain/index.js';
import { unwrap } from '../../../domain/testing.js';
import { DefaultFallbackProvider } from '../default-fallback/default-fallback-provider.js';
import { runFallbackProviderContract } from './fallback-provider.contract.js';
import { InMemoryTemplateStore } from './testing/in-memory-template-store.js';
import type { FallbackLogger } from './tenant-fallback-provider.js';
import { TenantFallbackProvider } from './tenant-fallback-provider.js';
import type { TemplateStore } from './template-store.js';

const noLogger: FallbackLogger = { warn: () => undefined };

runFallbackProviderContract('TenantFallbackProvider x in-memory store', () => {
  const store = new InMemoryTemplateStore();
  return {
    harness: {
      provider: () =>
        new TenantFallbackProvider({
          store,
          defaults: new DefaultFallbackProvider(),
          logger: noLogger,
        }),
      // eslint-disable-next-line @typescript-eslint/require-await -- mirrors the async harness
      put: async (tenantId, templateId, data) => {
        store.put(tenantId, templateId, data);
      },
    },
    tenant: (label) => label,
  };
});

const request = {
  tenantId: unwrap(TenantId.create('acme')),
  occasion: unwrap(Occasion.create({ kind: 'birthday' })),
  relationship: unwrap(Relationship.create({ kind: 'friend' })),
  locale: unwrap(Locale.create('en')),
};
const expected = await new DefaultFallbackProvider().fallbackFor(request);

describe('TenantFallbackProvider failure handling', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const build = (store: TemplateStore, logger: FallbackLogger = noLogger, deadlineMs?: number) =>
    new TenantFallbackProvider({
      store,
      defaults: new DefaultFallbackProvider(),
      logger,
      ...(deadlineMs === undefined ? {} : { deadlineMs }),
    });

  it('serves the code default and logs a warning when the store rejects', async () => {
    const warn = vi.fn();
    const store: TemplateStore = {
      find: () => Promise.reject(new Error('SECRET-xyz unavailable')),
    };
    const set = await build(store, { warn }).fallbackFor(request);
    expect(set.equals(expected)).toBe(true);
    expect(warn).toHaveBeenCalledWith('fallback.template_lookup_failed', {
      reason: 'store_error',
      tenantId: 'acme',
    });
    // The SDK error message must not reach the logs.
    expect(JSON.stringify(warn.mock.calls)).not.toContain('SECRET-xyz');
  });

  it('serves the code default when the store throws synchronously', async () => {
    const store: TemplateStore = {
      find: () => {
        throw new Error('boom');
      },
    };
    expect((await build(store).fallbackFor(request)).equals(expected)).toBe(true);
  });

  it('serves the code default when the store hangs past the deadline', async () => {
    vi.useFakeTimers();
    const warn = vi.fn();
    const store: TemplateStore = { find: () => new Promise(() => undefined) };
    const pending = build(store, { warn }, 50).fallbackFor(request);
    await vi.advanceTimersByTimeAsync(50);
    expect((await pending).equals(expected)).toBe(true);
    expect(warn).toHaveBeenCalledWith('fallback.template_lookup_failed', {
      reason: 'timeout',
      tenantId: 'acme',
    });
  });

  it.each(['garbage', null, 42])(
    'serves the code default for a non-object document (%s)',
    async (bad) => {
      const store = new InMemoryTemplateStore();
      store.put('acme', 'birthday-friend-en', bad);
      expect((await build(store).fallbackFor(request)).equals(expected)).toBe(true);
    },
  );

  it('logs invalid documents by id only, never their texts', async () => {
    const warn = vi.fn();
    const store = new InMemoryTemplateStore();
    store.put('acme', 'birthday-friend-en', { texts: ['SECRET-xyz'] });
    await build(store, { warn }).fallbackFor(request);
    expect(warn).toHaveBeenCalledWith('fallback.template_invalid', {
      templateId: 'birthday-friend-en',
      tenantId: 'acme',
    });
    expect(JSON.stringify(warn.mock.calls)).not.toContain('SECRET-xyz');
  });

  it('still serves the tenant template when the logger throws', async () => {
    const store = new InMemoryTemplateStore();
    const throwing: FallbackLogger = {
      warn: () => {
        throw new Error('logger down');
      },
    };
    // Valid doc: the logger is not even called, so also exercise the invalid and failing paths.
    store.put('acme', 'birthday-friend-en', {
      occasion: 'birthday',
      relationship: 'friend',
      locale: 'en',
      texts: ['Tenant one here.', 'Tenant two here.'],
    });
    const set = await build(store, throwing).fallbackFor(request);
    expect(set.items.map((m) => m.text)).toEqual(['Tenant one here.', 'Tenant two here.']);
    store.put('acme', 'birthday-friend-en', { texts: ['bad'] });
    expect((await build(store, throwing).fallbackFor(request)).equals(expected)).toBe(true);
    const failing: TemplateStore = { find: () => Promise.reject(new Error('x')) };
    expect((await build(failing, throwing).fallbackFor(request)).equals(expected)).toBe(true);
  });

  it('warns on a stored occasion/relationship/locale that does not match the id', async () => {
    const warn = vi.fn();
    const store = new InMemoryTemplateStore();
    store.put('acme', 'birthday-friend-en', {
      occasion: 'wedding',
      relationship: 'friend',
      locale: 'en',
      texts: ['Tenant one here.', 'Tenant two here.'],
    });
    expect((await build(store, { warn }).fallbackFor(request)).equals(expected)).toBe(true);
    expect(warn).toHaveBeenCalledWith('fallback.template_invalid', {
      templateId: 'birthday-friend-en',
      tenantId: 'acme',
    });
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects an invalid deadline (%s) at construction',
    (deadlineMs) => {
      expect(() => build(new InMemoryTemplateStore(), noLogger, deadlineMs)).toThrow(/deadline/i);
    },
  );
});
