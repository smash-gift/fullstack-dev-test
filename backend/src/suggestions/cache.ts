import { z } from "zod";
import type { Logger } from "pino";
import type { KeyValueStore } from "../cache/store.js";
import type { SuggestionRequest } from "./schemas.js";

const KEY_PREFIX = "suggestions:v1";

const cachedSuggestionsSchema = z.array(z.string().min(1)).min(2).max(3);

export class SuggestionCache {
  constructor(
    private readonly store: KeyValueStore,
    private readonly ttlSeconds: number,
    private readonly logger: Logger,
  ) {}

  async get(input: SuggestionRequest): Promise<string[] | null> {
    try {
      const raw = await this.store.get(cacheKey(input));
      if (!raw) return null;
      const parsed = cachedSuggestionsSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) {
        this.logger.warn({ key: cacheKey(input) }, "ignoring cache entry with unexpected shape");
        return null;
      }
      return parsed.data;
    } catch (error) {
      this.logger.warn({ err: error }, "cache read failed, continuing without cache");
      return null;
    }
  }

  async set(input: SuggestionRequest, suggestions: string[]): Promise<void> {
    try {
      await this.store.set(cacheKey(input), JSON.stringify(suggestions), this.ttlSeconds);
    } catch (error) {
      this.logger.warn({ err: error }, "cache write failed, continuing without cache");
    }
  }
}

export function cacheKey({ occasion, relationship }: SuggestionRequest): string {
  return `${KEY_PREFIX}:${normalize(occasion)}:${normalize(relationship)}`;
}

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}
