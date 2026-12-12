import type { Firestore } from 'firebase-admin/firestore';
import { describe, expect, it } from 'vitest';
import { TenantId } from '../../../../shared/kernel/index.js';
import {
  GiftMessage,
  Locale,
  Occasion,
  Relationship,
  SuggestionSet,
} from '../../../domain/index.js';
import { unwrap } from '../../../domain/testing.js';
import type { SuggestionHistoryEntry } from '../../../application/ports/suggestion-history-repository.js';
import {
  FirestoreSuggestionHistoryRepository,
  HistoryWriteTimeoutError,
} from './firestore-suggestion-history-repository.js';

const makeSet = (...texts: string[]): SuggestionSet =>
  unwrap(SuggestionSet.create(texts.map((t) => unwrap(GiftMessage.create(t)))));

const entry: SuggestionHistoryEntry = {
  requestId: 'req-1',
  tenantId: unwrap(TenantId.create('acme')),
  userId: 'user-1',
  occasion: unwrap(Occasion.create({ kind: 'other', label: 'SECRET-LABEL' })),
  relationship: unwrap(Relationship.create({ kind: 'friend' })),
  locale: unwrap(Locale.create('en')),
  source: 'llm',
  suggestions: makeSet('One', 'Two'),
  inputTokens: 1,
  outputTokens: 2,
  latencyMs: 3,
  promptVersion: 'v1',
  createdAt: new Date('2026-12-10T12:00:00.000Z'),
};

// A Firestore whose writes never settle: stands for a hung connection.
const hungDb = (): Firestore =>
  ({ doc: () => ({ create: () => new Promise<never>(() => undefined) }) }) as unknown as Firestore;

describe('FirestoreSuggestionHistoryRepository deadline', () => {
  it('rejects with a timeout error when the write hangs', async () => {
    const repo = new FirestoreSuggestionHistoryRepository({ db: hungDb(), deadlineMs: 20 });
    const started = Date.now();
    await expect(repo.save(entry)).rejects.toBeInstanceOf(HistoryWriteTimeoutError);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('rejects an invalid deadline at construction', () => {
    expect(() => new FirestoreSuggestionHistoryRepository({ db: hungDb(), deadlineMs: 0 })).toThrow(
      /deadline/,
    );
  });

  it('does not put the entry text in the timeout error', async () => {
    const repo = new FirestoreSuggestionHistoryRepository({ db: hungDb(), deadlineMs: 10 });
    const error = (await repo.save(entry).catch((e: unknown) => e)) as Error;
    expect(error.message).not.toContain('One');
    expect(error.message).not.toContain('SECRET-LABEL');
    expect(JSON.stringify(error)).not.toContain('SECRET-LABEL');
    expect(error.name).toBe('HistoryWriteTimeoutError');
  });

  it('passes a plain Firestore rejection through unchanged', async () => {
    const failure = Object.assign(new Error('boom'), { code: 6 });
    const db = {
      doc: () => ({ create: () => Promise.reject(failure) }),
    } as unknown as Firestore;
    const repo = new FirestoreSuggestionHistoryRepository({ db, deadlineMs: 1000 });
    await expect(repo.save(entry)).rejects.toBe(failure);
  });
});
