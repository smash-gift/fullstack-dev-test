import { createApp } from './app';
import { config } from './config';
import { createNoopCache, createTtlCache } from './lib/cache';
import { logger } from './lib/logger';
import { createGeminiClient } from './services/llm.gemini';
import { createSuggestionService } from './services/suggestionService';

const llm = createGeminiClient({
  apiKey: config.geminiApiKey,
  model: config.geminiModel,
  timeoutMs: config.llmTimeoutMs,
});

const cache =
  config.cacheTtlMs > 0 ? createTtlCache({ ttlMs: config.cacheTtlMs }) : createNoopCache();

const suggestionService = createSuggestionService({ llm, cache, logger });

const app = createApp({
  suggestionService,
  logger,
  corsOrigin: config.corsOrigin,
  rateLimit: config.rateLimit,
});

if (!config.geminiApiKey) {
  logger.warn('gemini_api_key_missing', {
    hint: 'Set GEMINI_API_KEY in backend/.env. Until then the API answers with the fallback.',
  });
}

app.listen(config.port, () => {
  logger.info('backend_listening', {
    port: config.port,
    model: config.geminiModel,
    cacheTtlMs: config.cacheTtlMs,
    rateLimitPerWindow: config.rateLimit.max,
  });
});
