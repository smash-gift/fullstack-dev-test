import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../../modules/shared/platform/config.js';
import { getAuthClient, getFirestoreClient } from '../../modules/shared/platform/firebase-admin.js';
import { TenantId } from '../../modules/shared/kernel/index.js';
import { TenantScopedRepository } from '../../modules/shared/platform/firestore/tenant-scoped-repository.js';
import { fallbackTemplateId } from '../../modules/suggestions/adapters/out/firestore/index.js';
import { FirestoreTenantRepository } from '../../modules/tenancy/adapters/out/firestore/index.js';
import { computeConfigVersion } from '../../modules/tenancy/adapters/out/firestore/index.js';
import { runSeed } from './run-seed.js';
import { TENANT_SEEDS } from './seed-data.js';
import type { TenantSeed } from './seed-data.js';

// Runs under `firebase emulators:exec`. The password is generated per run, never a real secret.
const PASSWORD = randomUUID();
const config = loadConfig();
const db = getFirestoreClient(config);
const auth = getAuthClient(config);

// Test-side reader: even tests read tenant data through the tenant-scoped base class.
class SeedReader extends TenantScopedRepository {
  constructor() {
    super(db);
  }
  async plantTemplate(id: string, templateId: string): Promise<void> {
    const created = TenantId.create(id);
    if (!created.ok) throw new Error('bad id');
    await this.docRefForTrustedTenantId(created.value, 'fallbackTemplates', templateId).set({
      texts: ['stale one', 'stale two'],
    });
  }
  async tenant(id: string) {
    const created = TenantId.create(id);
    if (!created.ok) throw new Error('bad id');
    return (await this.tenantDocForTrustedTenantId(created.value).get()).data();
  }
  async templates(id: string) {
    const created = TenantId.create(id);
    if (!created.ok) throw new Error('bad id');
    const snapshot = await this.collectionForTrustedTenantId(
      created.value,
      'fallbackTemplates',
    ).get();
    return snapshot.docs.map((d) => ({ id: d.id, texts: d.get('texts') as unknown }));
  }
}

const trustedTenantId = (id: string): TenantId => {
  const created = TenantId.create(id);
  if (!created.ok) throw new Error('bad id');
  return created.value;
};

describe('seed (emulators)', () => {
  const reader = new SeedReader();

  beforeAll(async () => {
    await runSeed({ db, auth, demoPassword: PASSWORD });
    await runSeed({ db, auth, demoPassword: PASSWORD });
  });

  it('writes both tenants with their config', async () => {
    for (const seed of TENANT_SEEDS) {
      const data = await reader.tenant(seed.id);
      expect(data).toMatchObject({
        name: seed.name,
        status: 'active',
        brandVoice: seed.brandVoice,
        defaultTone: seed.defaultTone,
        defaultLocale: seed.defaultLocale,
        monthlyQuota: seed.monthlyQuota,
      });
      expect(data?.configVersion).toMatch(/^[0-9a-f]{16}$/);
    }
  });

  it('writes tenant documents the tenancy repository reads back as valid active tenants', async () => {
    const repository = new FirestoreTenantRepository({ db });
    for (const seed of TENANT_SEEDS) {
      const found = await repository.findById(trustedTenantId(seed.id));
      if (!found.ok || found.value === undefined) throw new Error(`${seed.id} not readable`);
      expect(found.value.isActive()).toBe(true);
      expect(found.value.brandVoice.value).toBe(seed.brandVoice);
      expect(found.value.defaultLocale.value).toBe(seed.defaultLocale);
      expect(found.value.monthlyQuota).toBe(seed.monthlyQuota);
    }
  });

  it('stores exactly the seeded template documents, with their texts, after two runs', async () => {
    for (const seed of TENANT_SEEDS) {
      const templates = await reader.templates(seed.id);
      expect(templates.map((t) => t.id).sort()).toEqual(
        seed.fallbackTemplates
          .map((t) => fallbackTemplateId(t.occasion, t.relationship, t.locale))
          .sort(),
      );
      for (const expected of seed.fallbackTemplates) {
        expect(
          templates.find(
            (t) =>
              t.id ===
              fallbackTemplateId(expected.occasion, expected.relationship, expected.locale),
          )?.texts,
        ).toEqual(expected.texts);
      }
    }
  });

  it('derives the stored configVersion from the stored (normalised) text, even for padded seed input', async () => {
    const [acme] = TENANT_SEEDS;
    if (acme === undefined) throw new Error('no seed');
    const padded: TenantSeed = {
      ...acme,
      id: 'padded-seed',
      brandVoice: `  ${acme.brandVoice.replace(' ', '    ')}  `,
      demoUser: { uid: 'demo-padded', email: 'demo@padded.test' },
    };
    await runSeed({ db, auth, demoPassword: PASSWORD, tenants: [padded] });
    const stored = await reader.tenant('padded-seed');
    expect(stored?.brandVoice).not.toBe(padded.brandVoice);
    expect(stored?.configVersion).toBe(
      computeConfigVersion({
        brandVoice: stored?.brandVoice as string,
        defaultTone: stored?.defaultTone as string,
      }),
    );
  });

  it('keeps configVersion unchanged when the seed runs again', async () => {
    const before: unknown = (await reader.tenant('acme'))?.configVersion;
    await runSeed({ db, auth, demoPassword: PASSWORD });
    expect((await reader.tenant('acme'))?.configVersion).toBe(before);
  });

  it('maps each seeded email to exactly its uid and tenantId claim', async () => {
    for (const seed of TENANT_SEEDS) {
      const user = await auth.getUserByEmail(seed.demoUser.email);
      expect(user.uid).toBe(seed.demoUser.uid);
      expect(user.customClaims).toEqual({ tenantId: seed.id });
    }
  });

  it('does not store the password in Firestore', async () => {
    for (const seed of TENANT_SEEDS) {
      const dump = JSON.stringify([await reader.tenant(seed.id), await reader.templates(seed.id)]);
      expect(dump).not.toContain(PASSWORD);
    }
  });

  it('removes a template that is no longer in the seed', async () => {
    await reader.plantTemplate('acme', 'stale-template');
    expect((await reader.templates('acme')).map((t) => t.id)).toContain('stale-template');

    await runSeed({ db, auth, demoPassword: PASSWORD });

    expect((await reader.templates('acme')).map((t) => t.id)).not.toContain('stale-template');
  });

  it('converges a tampered demo user back to the seeded state', async () => {
    const acme = TENANT_SEEDS[0];
    if (!acme) throw new Error('seed has no tenants');
    const { uid, email } = acme.demoUser;
    await auth.setCustomUserClaims(uid, { tenantId: 'globex', extra: true });
    await auth.updateUser(uid, { password: randomUUID(), emailVerified: false, disabled: true });

    await runSeed({ db, auth, demoPassword: PASSWORD });

    const user = await auth.getUser(uid);
    expect(user.customClaims).toEqual({ tenantId: 'acme' });
    expect(user.emailVerified).toBe(true);
    expect(user.disabled).toBe(false);
    expect(user.email).toBe(email);
  });

  it('aborts on an email owned by another uid before writing any tenant data', async () => {
    const [first] = TENANT_SEEDS;
    if (!first) throw new Error('seed has no tenants');
    const conflict: TenantSeed = {
      ...first,
      id: 'conflict-tenant',
      demoUser: { uid: 'demo-conflict', email: 'conflict@example.test' },
    };
    const other = await auth.createUser({ uid: 'someone-else', email: conflict.demoUser.email });
    try {
      await expect(
        runSeed({ db, auth, demoPassword: PASSWORD, tenants: [conflict] }),
      ).rejects.toThrow(/already belongs to another user/);
      expect(await reader.tenant('conflict-tenant')).toBeUndefined();
    } finally {
      await auth.deleteUser(other.uid);
    }
  });
});
