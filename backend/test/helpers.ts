import { pino } from "pino";
import { MemoryStore, type KeyValueStore } from "../src/cache/store.js";
import { createApp } from "../src/http/app.js";
import { FakeProvider, type FakeScript } from "../src/llm/fake.js";
import { SuggestionCache } from "../src/suggestions/cache.js";
import { SuggestionService } from "../src/suggestions/service.js";

export const silentLogger = pino({ level: "silent" });

export interface TestAppOptions {
  script?: FakeScript;
  store?: KeyValueStore;
  rateLimitMax?: number;
  timeoutMs?: number;
  maxRetries?: number;
  totalBudgetMs?: number;
}

export function buildTestApp({
  script,
  store = new MemoryStore(),
  rateLimitMax = 100,
  timeoutMs = 200,
  maxRetries = 1,
  totalBudgetMs = 5_000,
}: TestAppOptions = {}) {
  const provider = new FakeProvider(script);
  const service = new SuggestionService({
    provider,
    cache: new SuggestionCache(store, 60, silentLogger),
    resilience: { timeoutMs, maxRetries, totalBudgetMs, backoffMs: 1 },
    logger: silentLogger,
  });
  const app = createApp({
    service,
    logger: silentLogger,
    trustProxyHops: 0,
    rateLimit: { windowMs: 60_000, max: rateLimitMax },
  });
  return { app, provider };
}

export class FailingStore implements KeyValueStore {
  async get(): Promise<string | null> {
    throw new Error("redis down");
  }
  async set(): Promise<void> {
    throw new Error("redis down");
  }
}

export const birthdayFriend = { occasion: "Birthday", relationship: "Friend" };
