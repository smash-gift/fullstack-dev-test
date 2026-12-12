import type { Firestore } from 'firebase-admin/firestore';
import type {
  SuggestionHistoryEntry,
  SuggestionHistoryRepository,
} from '../../../application/ports/suggestion-history-repository.js';
import { TenantScopedRepository } from '../../../../shared/platform/firestore/tenant-scoped-repository.js';

export const HISTORY_COLLECTION = 'suggestionRequests';
export const DEFAULT_WRITE_DEADLINE_MS = 2000;

// Fixed message: the use case reports only the class name, and nothing from the entry may leak.
export class HistoryWriteTimeoutError extends Error {
  override readonly name = 'HistoryWriteTimeoutError';
  constructor() {
    super('suggestion history write timed out');
  }
}

// Writes `tenants/{tenantId}/suggestionRequests/{requestId}`. The document id is the
// server-generated requestId (never the client's x-request-id), so the feedback flow can look it
// up by id inside the caller's tenant.
//
// Privacy: the document keeps the "other" labels (user text) because feedback and analytics need
// them; they are stored, never logged. Errors here carry no entry data.
export class FirestoreSuggestionHistoryRepository
  extends TenantScopedRepository
  implements SuggestionHistoryRepository
{
  private readonly deadlineMs: number;

  constructor(deps: { readonly db: Firestore; readonly deadlineMs?: number }) {
    super(deps.db);
    const deadlineMs = deps.deadlineMs ?? DEFAULT_WRITE_DEADLINE_MS;
    // A zero/NaN deadline would fail (or never arm) every write: fail at startup instead.
    if (!Number.isFinite(deadlineMs) || deadlineMs <= 0) {
      throw new Error('history write deadline must be a finite number of ms greater than 0');
    }
    this.deadlineMs = deadlineMs;
  }

  async save(entry: SuggestionHistoryEntry): Promise<void> {
    // The tenant id comes from the verified TenantContext upstream (the use case input), never
    // from the client, so the trusted accessor is appropriate.
    const ref = this.docRefForTrustedTenantId(entry.tenantId, HISTORY_COLLECTION, entry.requestId);
    // create(), not set(): a duplicate requestId must fail instead of overwriting a stored record.
    const write = ref.create({
      occasion: labelled(entry.occasion),
      relationship: labelled(entry.relationship),
      locale: entry.locale.value,
      source: entry.source,
      suggestions: entry.suggestions.items.map((m) => m.text),
      inputTokens: entry.inputTokens,
      outputTokens: entry.outputTokens,
      latencyMs: entry.latencyMs,
      promptVersion: entry.promptVersion,
      userId: entry.userId,
      // The SDK stores a JS Date as a Firestore Timestamp.
      createdAt: entry.createdAt,
    });
    // The deadline does not cancel `create`: the write may still land after a
    // HistoryWriteTimeoutError (counted as a timeout; accepted, since nothing retries).
    // Firestore errors pass through unchanged. Mapping gRPC codes to a bounded errorName label
    // (already_exists vs unavailable) is skipped: the use case reports `error.name`, and wrapping
    // would hide the SDK error from callers; revisit if alerts need to tell them apart.
    await withDeadline(write, this.deadlineMs);
  }
}

// Firestore rejects `undefined`, so the label key is omitted when absent.
const labelled = (v: {
  readonly kind: string;
  readonly label: string | undefined;
}): { kind: string; label?: string } =>
  v.label === undefined ? { kind: v.kind } : { kind: v.kind, label: v.label };

const withDeadline = async (work: Promise<unknown>, ms: number): Promise<void> => {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new HistoryWriteTimeoutError());
    }, ms);
  });
  try {
    // Late rejection of `work` after the timeout is swallowed by race (handled), not unhandled.
    await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
};
