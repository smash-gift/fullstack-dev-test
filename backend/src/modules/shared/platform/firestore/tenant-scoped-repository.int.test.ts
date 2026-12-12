import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { TenantId } from '../../kernel/index.js';
import type { TenantContext } from '../../kernel/index.js';
import { loadConfig } from '../config.js';
import { getFirestoreClient } from '../firebase-admin.js';
import { TenantScopedRepository } from './tenant-scoped-repository.js';

// Runs under `firebase emulators:exec` (FIRESTORE_EMULATOR_HOST is set by the CLI).
// Under `emulators:exec` the emulator hosts are in process.env, which loadConfig validates.
const config = loadConfig();
const db = getFirestoreClient(config);

const tenantId = (value: string): TenantId => {
  const created = TenantId.create(value);
  if (!created.ok) throw new Error('fixture tenant id is invalid');
  return created.value;
};

const contextOf = (id: TenantId): TenantContext => ({
  tenant: { id, configVersion: '1', brandVoice: '', tone: '', monthlyQuota: 1 },
  userId: 'user-1',
});

class NotesRepository extends TenantScopedRepository {
  constructor() {
    super(db);
  }

  async add(context: TenantContext, text: string): Promise<string> {
    const ref = await this.collection(context, 'notes').add({ text });
    return ref.id;
  }

  async put(context: TenantContext, id: string, text: string): Promise<void> {
    await this.docRef(context, 'notes', id).set({ text });
  }

  async list(context: TenantContext): Promise<string[]> {
    const snapshot = await this.collection(context, 'notes').get();
    return snapshot.docs.map((d) => String(d.get('text')));
  }

  async setConfig(context: TenantContext, tone: string): Promise<void> {
    await this.tenantDoc(context).set({ tone });
  }

  async bootstrapConfig(tenantId: TenantId, tone: string): Promise<void> {
    await this.tenantDocForTrustedTenantId(tenantId).set({ tone });
  }
}

// Each test owns its tenant ids, so no test depends on what another left behind.
const owned: string[] = [];
const fresh = (label: string): TenantId => {
  const id = tenantId(`${label}-${randomUUID().slice(0, 8)}`);
  owned.push(id.value);
  return id;
};

describe('TenantScopedRepository (Firestore emulator)', () => {
  const repo = new NotesRepository();

  afterAll(async () => {
    await Promise.all(owned.map((id) => db.recursiveDelete(db.doc(`tenants/${id}`))));
  });

  it('writes under tenants/{id}/... and nowhere else', async () => {
    const acme = fresh('acme');
    const id = await repo.add(contextOf(acme), 'hello acme');

    const raw = await db.doc(`tenants/${acme.value}/notes/${id}`).get();
    expect(raw.exists).toBe(true);
    expect(raw.get('text')).toBe('hello acme');
    expect((await db.collection('notes').get()).empty).toBe(true);
  });

  it('keeps two tenants invisible to each other', async () => {
    const acme = contextOf(fresh('acme'));
    const globex = contextOf(fresh('globex'));
    await repo.add(acme, 'acme secret');
    await repo.add(globex, 'globex secret');

    expect(await repo.list(acme)).toEqual(['acme secret']);
    expect(await repo.list(globex)).toEqual(['globex secret']);
  });

  it('addresses a document by validated id inside the tenant', async () => {
    const acme = fresh('acme');
    await repo.put(contextOf(acme), '2026-12', 'by id');

    expect((await db.doc(`tenants/${acme.value}/notes/2026-12`).get()).get('text')).toBe('by id');
    await expect(repo.put(contextOf(acme), '../other', 'x')).rejects.toThrow(/document id/);
  });

  it('reads and writes the tenant root document', async () => {
    const acme = fresh('acme');
    await repo.setConfig(contextOf(acme), 'warm');

    expect((await db.doc(`tenants/${acme.value}`).get()).get('tone')).toBe('warm');
  });

  it('supports the trusted-id bootstrap variant on the same layout', async () => {
    const acme = fresh('acme');
    await repo.bootstrapConfig(acme, 'seeded');

    expect((await db.doc(`tenants/${acme.value}`).get()).get('tone')).toBe('seeded');
  });
});
