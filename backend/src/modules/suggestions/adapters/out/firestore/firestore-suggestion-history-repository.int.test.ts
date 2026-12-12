import { randomUUID } from 'node:crypto';
import type { Timestamp } from 'firebase-admin/firestore';
import { afterAll, describe, expect, it } from 'vitest';
import { TenantId } from '../../../../shared/kernel/index.js';
import { loadConfig } from '../../../../shared/platform/config.js';
import { getFirestoreClient } from '../../../../shared/platform/firebase-admin.js';
import { TenantScopedRepository } from '../../../../shared/platform/firestore/tenant-scoped-repository.js';
import type { SuggestionHistoryEntry } from '../../../application/ports/suggestion-history-repository.js';
import {
  GiftMessage,
  Locale,
  Occasion,
  Relationship,
  SuggestionSet,
} from '../../../domain/index.js';
import { unwrap } from '../../../domain/testing.js';
import {
  FirestoreSuggestionHistoryRepository,
  HISTORY_COLLECTION,
} from './firestore-suggestion-history-repository.js';

const makeSet = (...texts: string[]): SuggestionSet =>
  unwrap(SuggestionSet.create(texts.map((t) => unwrap(GiftMessage.create(t)))));

// Runs under `firebase emulators:exec` (see `npm run test:integration`).
const db = getFirestoreClient(loadConfig());
const repo = new FirestoreSuggestionHistoryRepository({ db });

// Test-only reader/cleaner: raw access is forbidden outside TenantScopedRepository.
class HistoryFixtures extends TenantScopedRepository {
  private readonly written: { tenantId: TenantId; id: string }[] = [];
  constructor() {
    super(db);
  }
  track(tenantId: TenantId, id: string): void {
    this.written.push({ tenantId, id });
  }
  async read(tenantId: TenantId, id: string): Promise<Record<string, unknown> | undefined> {
    const snap = await this.docRefForTrustedTenantId(tenantId, HISTORY_COLLECTION, id).get();
    return snap.exists ? snap.data() : undefined;
  }
  async cleanUp(): Promise<void> {
    for (const { tenantId, id } of this.written) {
      await this.docRefForTrustedTenantId(tenantId, HISTORY_COLLECTION, id).delete();
    }
  }
}
const fixtures = new HistoryFixtures();
afterAll(async () => {
  await fixtures.cleanUp();
});

const fresh = (overrides: Partial<SuggestionHistoryEntry> = {}): SuggestionHistoryEntry => {
  const suffix = randomUUID().slice(0, 8);
  const built: SuggestionHistoryEntry = {
    requestId: `req-${suffix}`,
    tenantId: unwrap(TenantId.create(`t-${suffix}`)),
    userId: 'user-1',
    occasion: unwrap(Occasion.create({ kind: 'other', label: 'Housewarming' })),
    relationship: unwrap(Relationship.create({ kind: 'friend' })),
    locale: unwrap(Locale.create('pt-BR')),
    source: 'llm',
    suggestions: makeSet('One', 'Two'),
    inputTokens: 11,
    outputTokens: 22,
    latencyMs: 333,
    promptVersion: 'v1',
    createdAt: new Date('2026-12-10T12:00:00.000Z'),
    ...overrides,
  };
  fixtures.track(built.tenantId, built.requestId);
  return built;
};

describe('FirestoreSuggestionHistoryRepository x Firestore emulator', () => {
  it('stores every field at tenants/{tenant}/suggestionRequests/{requestId}', async () => {
    const e = fresh();
    await repo.save(e);
    const data = await fixtures.read(e.tenantId, e.requestId);
    expect(data).toMatchObject({
      occasion: { kind: 'other', label: 'Housewarming' },
      relationship: { kind: 'friend' },
      locale: 'pt-BR',
      source: 'llm',
      suggestions: ['One', 'Two'],
      inputTokens: 11,
      outputTokens: 22,
      latencyMs: 333,
      promptVersion: 'v1',
      userId: 'user-1',
    });
    expect(data?.createdAt).toHaveProperty('toDate');
    expect((data?.createdAt as Timestamp).toDate()).toEqual(e.createdAt);
    // No label key for kinds without a label.
    expect(data?.relationship).toEqual({ kind: 'friend' });
  });

  it('keeps tenants isolated, even with the same requestId', async () => {
    const a = fresh({ requestId: `same-${randomUUID().slice(0, 8)}` });
    const b = fresh({ requestId: a.requestId, userId: 'user-b' });
    await repo.save(a);
    await repo.save(b);
    expect((await fixtures.read(a.tenantId, a.requestId))?.userId).toBe('user-1');
    expect((await fixtures.read(b.tenantId, b.requestId))?.userId).toBe('user-b');
  });

  it('does not overwrite an existing requestId (create semantics)', async () => {
    const first = fresh();
    await repo.save(first);
    await expect(repo.save({ ...first, latencyMs: 999, userId: 'intruder' })).rejects.toMatchObject(
      { code: 6 },
    );
    const data = await fixtures.read(first.tenantId, first.requestId);
    expect(data).toMatchObject({ latencyMs: 333, userId: 'user-1' });
  });
});
