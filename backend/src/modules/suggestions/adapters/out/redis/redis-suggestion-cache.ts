import type { Redis } from 'ioredis';
import { GiftMessage, SuggestionSet } from '../../../domain/index.js';
import type {
  SuggestionCache,
  SuggestionCacheKey,
} from '../../../application/ports/suggestion-cache.js';
import { buildSuggestionCacheKey, SUGGESTION_CACHE_TTL_SECONDS } from './cache-key.js';

// Bump when the stored shape changes: older entries then fail the check below and read as a miss,
// so a deploy degrades to regeneration instead of to errors.
const SCHEMA_VERSION = 1;

interface StoredEntry {
  readonly v: number;
  readonly messages: readonly string[];
}

function isStoredEntry(value: unknown): value is StoredEntry {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as { v?: unknown; messages?: unknown };
  return (
    entry.v === SCHEMA_VERSION &&
    Array.isArray(entry.messages) &&
    entry.messages.every((m) => typeof m === 'string')
  );
}

// Redis errors propagate on purpose: the use case treats a rejection as a miss / ignored write and
// reports it. Only corrupt DATA is swallowed here (a miss), because it is not an outage.
export class RedisSuggestionCache implements SuggestionCache {
  constructor(private readonly redis: Redis) {}

  async get(key: SuggestionCacheKey): Promise<SuggestionSet | undefined> {
    const raw = await this.redis.get(buildSuggestionCacheKey(key));
    if (raw === null) return undefined;
    return rehydrate(raw);
  }

  async set(key: SuggestionCacheKey, messages: SuggestionSet): Promise<void> {
    const entry: StoredEntry = { v: SCHEMA_VERSION, messages: messages.items.map((m) => m.text) };
    await this.redis.set(
      buildSuggestionCacheKey(key),
      JSON.stringify(entry),
      'EX',
      SUGGESTION_CACHE_TTL_SECONDS,
    );
  }
}

// Goes back through the domain factories so a hand-edited or old entry that breaks today's rules
// (length, count, duplicates) is a miss, never an invalid SuggestionSet in the response.
function rehydrate(raw: string): SuggestionSet | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!isStoredEntry(parsed)) return undefined;
  const items: GiftMessage[] = [];
  for (const text of parsed.messages) {
    const message = GiftMessage.create(text);
    if (!message.ok) return undefined;
    items.push(message.value);
  }
  const set = SuggestionSet.create(items);
  return set.ok ? set.value : undefined;
}
