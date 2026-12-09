import {
  defineInt,
  defineSecret,
  defineString,
} from 'firebase-functions/params';

export const openAiApiKey = defineSecret('OPENAI_API_KEY');

export const params = {
  llmProvider: defineString('LLM_PROVIDER', { default: 'openai' }),
  fakeLlmMode: defineString('FAKE_LLM_MODE', { default: 'ok' }),
  // No default: the model is chosen where it is deployed.
  openAiModel: defineString('OPENAI_MODEL'),
  // Strings: there is no float param.
  openAiTemperature: defineString('OPENAI_TEMPERATURE', { default: '0.8' }),
  openAiInputUsdPer1M: defineString('OPENAI_INPUT_USD_PER_1M', {
    default: '',
  }),
  openAiOutputUsdPer1M: defineString('OPENAI_OUTPUT_USD_PER_1M', {
    default: '',
  }),
  openAiMaxOutputTokens: defineInt('OPENAI_MAX_OUTPUT_TOKENS', {
    default: 300,
  }),
  llmAttemptTimeoutMs: defineInt('LLM_ATTEMPT_TIMEOUT_MS', { default: 6000 }),
  llmTotalBudgetMs: defineInt('LLM_TOTAL_BUDGET_MS', { default: 12000 }),
  llmMaxAttempts: defineInt('LLM_MAX_ATTEMPTS', { default: 2 }),
  cacheTtlSeconds: defineInt('CACHE_TTL_SECONDS', { default: 86400 }),
  rateLimitMax: defineInt('RATE_LIMIT_MAX', { default: 10 }),
  rateLimitWindowSeconds: defineInt('RATE_LIMIT_WINDOW_SECONDS', {
    default: 60,
  }),
};
