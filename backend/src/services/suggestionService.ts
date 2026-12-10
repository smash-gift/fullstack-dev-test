import type { TtlCache } from '../lib/cache';
import { LlmError } from '../lib/errors';
import type { Logger } from '../lib/logger';
import type { SuggestionRequest, SuggestionsResponse } from '../types';
import { buildFallbackSuggestions } from './fallback';
import type { LlmClient } from './llm.types';

export interface SuggestionService {
  suggest(input: SuggestionRequest): Promise<SuggestionsResponse>;
}

function cacheKey(input: SuggestionRequest): string {
  return `${normalizeKeyPart(input.occasion)}|${normalizeKeyPart(input.relationship)}`;
}

function normalizeKeyPart(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/\s+/g, ' ')
    .trim();
}

export function createSuggestionService(deps: {
  llm: LlmClient;
  cache: TtlCache;
  logger: Logger;
}): SuggestionService {
  return {
    async suggest(input) {
      const key = cacheKey(input);
      const cached = deps.cache.get(key);

      if (cached) {
        deps.logger.info('suggestions_cache_hit', { key });
        return { suggestions: cached, fallback: false };
      }

      try {
        const suggestions = await deps.llm.generateSuggestions(input);
        deps.cache.set(key, suggestions);
        deps.logger.info('suggestions_generated', { key, count: suggestions.length });
        return { suggestions, fallback: false };
      } catch (error) {
        // Never leak provider details to the client: log them and return safe text.
        if (error instanceof LlmError) {
          deps.logger.warn('llm_failed_using_fallback', {
            key,
            kind: error.kind,
            status: error.status,
            message: error.message,
          });
        } else {
          deps.logger.error('llm_unexpected_error', {
            key,
            message: error instanceof Error ? error.message : String(error),
          });
        }

        return { suggestions: buildFallbackSuggestions(input), fallback: true };
      }
    },
  };
}
