import type { Auth } from 'firebase-admin/auth';
import { describe, expect, it } from 'vitest';
import { TenantId } from '../../modules/shared/kernel/index.js';
import {
  GiftMessage,
  LOCALES,
  OCCASION_KINDS,
  RELATIONSHIP_KINDS,
  SuggestionSet,
} from '../../modules/suggestions/index.js';
import { fallbackTemplateId } from '../../modules/suggestions/adapters/out/firestore/index.js';
import { preflightDemoUsers } from './demo-user-seeder.js';
import { assertEmulatorOnly, loadSeedConfig, SeedConfigError } from './seed-config.js';
import { TENANT_SEEDS } from './seed-data.js';

const keysOf = (fn: () => unknown): readonly string[] => {
  try {
    fn();
  } catch (error) {
    if (error instanceof SeedConfigError) return error.invalidKeys;
    throw error;
  }
  return [];
};

describe('seed data', () => {
  it('defines acme (warm, en) and globex (formal, pt-BR)', () => {
    const by = Object.fromEntries(TENANT_SEEDS.map((t) => [t.id, t]));
    expect(by.acme).toMatchObject({ defaultTone: 'warm', defaultLocale: 'en' });
    expect(by.globex).toMatchObject({ defaultTone: 'formal', defaultLocale: 'pt-BR' });
  });

  it.each(TENANT_SEEDS)('$id: ids are valid and each template is a valid SuggestionSet', (t) => {
    expect(TenantId.create(t.id).ok).toBe(true);
    expect(t.monthlyQuota).toBeGreaterThan(0);
    expect(t.fallbackTemplates.length).toBeGreaterThan(0);
    expect(
      new Set(
        t.fallbackTemplates.map((f) => fallbackTemplateId(f.occasion, f.relationship, f.locale)),
      ).size,
    ).toBe(t.fallbackTemplates.length);
    for (const f of t.fallbackTemplates) {
      expect(OCCASION_KINDS).toContain(f.occasion);
      expect(RELATIONSHIP_KINDS).toContain(f.relationship);
      expect(LOCALES).toContain(f.locale);
      // Same shape the code-default catalog serves: 2 to 3 messages per (occasion, relationship, locale).
      const messages = f.texts.map((text) => {
        const m = GiftMessage.create(text);
        if (!m.ok)
          throw new Error(`${f.occasion}/${f.relationship}/${f.locale}: ${m.error.message}`);
        return m.value;
      });
      expect(SuggestionSet.create(messages).ok).toBe(true);
    }
  });

  it('gives each tenant a distinct demo uid and email', () => {
    expect(new Set(TENANT_SEEDS.map((t) => t.demoUser.uid)).size).toBe(TENANT_SEEDS.length);
    expect(new Set(TENANT_SEEDS.map((t) => t.demoUser.email)).size).toBe(TENANT_SEEDS.length);
  });
});

describe('loadSeedConfig', () => {
  it('returns the password when set', () => {
    expect(loadSeedConfig({ SEED_DEMO_PASSWORD: 'test-only-pass' }).demoPassword).toBe(
      'test-only-pass',
    );
  });

  it.each([
    {},
    { SEED_DEMO_PASSWORD: '' },
    { SEED_DEMO_PASSWORD: '  ' },
    { SEED_DEMO_PASSWORD: 'abc' },
    { SEED_DEMO_PASSWORD: ' padded-password' },
    { SEED_DEMO_PASSWORD: 'padded-password\n' },
  ])('fails naming only the key for %o', (env) => {
    let caught: unknown;
    try {
      loadSeedConfig(env);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SeedConfigError);
    const message = (caught as Error).message;
    expect(message).toContain('SEED_DEMO_PASSWORD');
    if (env.SEED_DEMO_PASSWORD?.trim())
      expect(message).not.toContain(env.SEED_DEMO_PASSWORD.trim());
  });
});

describe('assertEmulatorOnly', () => {
  const ok = {
    FIREBASE_PROJECT_ID: 'demo-smash',
    FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
    FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
    NODE_ENV: 'development',
  };

  it('accepts a demo project with both emulator hosts', () => {
    expect(
      keysOf(() => {
        assertEmulatorOnly(ok);
      }),
    ).toEqual([]);
  });

  it.each([
    ['a real project id', { FIREBASE_PROJECT_ID: 'my-real-project' }, 'FIREBASE_PROJECT_ID'],
    ['a missing project id', { FIREBASE_PROJECT_ID: undefined }, 'FIREBASE_PROJECT_ID'],
    ['no Firestore emulator', { FIRESTORE_EMULATOR_HOST: undefined }, 'FIRESTORE_EMULATOR_HOST'],
    ['no Auth emulator', { FIREBASE_AUTH_EMULATOR_HOST: '' }, 'FIREBASE_AUTH_EMULATOR_HOST'],
    ['production', { NODE_ENV: 'production' }, 'NODE_ENV'],
  ])('refuses %s, naming the key', (_label, override, key) => {
    expect(
      keysOf(() => {
        assertEmulatorOnly({ ...ok, ...override });
      }),
    ).toEqual([key]);
  });
});

describe('preflightDemoUsers', () => {
  const [acme] = TENANT_SEEDS;
  if (!acme) throw new Error('seed has no tenants');
  const authWith = (lookup: () => Promise<{ uid: string }>): Auth =>
    ({ getUserByEmail: lookup }) as unknown as Auth;

  it('passes when the email is free', async () => {
    const auth = authWith(() =>
      Promise.reject(Object.assign(new Error('x'), { code: 'auth/user-not-found' })),
    );
    await expect(preflightDemoUsers(auth, [acme])).resolves.toBeUndefined();
  });

  it('passes when the email already belongs to the expected uid', async () => {
    const auth = authWith(() => Promise.resolve({ uid: acme.demoUser.uid }));
    await expect(preflightDemoUsers(auth, [acme])).resolves.toBeUndefined();
  });

  it('fails clearly when the email belongs to another uid', async () => {
    const auth = authWith(() => Promise.resolve({ uid: 'someone-else' }));
    await expect(preflightDemoUsers(auth, [acme])).rejects.toThrow(
      new RegExp(`${acme.demoUser.email}.*${acme.demoUser.uid}`),
    );
  });
});
