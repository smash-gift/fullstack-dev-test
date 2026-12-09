import { afterEach, expect, test, vi } from 'vitest';
import { loadConfig } from './load-config.js';

// At runtime the Firebase CLI puts every param, defaults included, in the env.
const PARAMS = {
  LLM_PROVIDER: 'openai',
  OPENAI_MODEL: 'gpt-test',
  OPENAI_TEMPERATURE: '0.8',
  OPENAI_MAX_OUTPUT_TOKENS: '300',
  LLM_ATTEMPT_TIMEOUT_MS: '6000',
  LLM_TOTAL_BUDGET_MS: '12000',
  LLM_MAX_ATTEMPTS: '2',
  CACHE_TTL_SECONDS: '86400',
  RATE_LIMIT_MAX: '10',
  RATE_LIMIT_WINDOW_SECONDS: '60',
  FAKE_LLM_MODE: 'ok',
  OPENAI_INPUT_USD_PER_1M: '0.4',
  OPENAI_OUTPUT_USD_PER_1M: '1.6',
};

const stubParams = (overrides: Partial<typeof PARAMS> = {}) => {
  for (const [name, value] of Object.entries({ ...PARAMS, ...overrides })) {
    vi.stubEnv(name, value);
  }
};

afterEach(() => {
  vi.unstubAllEnvs();
});

test('maps the params to a typed config', () => {
  stubParams();

  expect(loadConfig()).toEqual({
    llm: {
      provider: 'openai',
      openAi: { model: 'gpt-test', temperature: 0.8, maxOutputTokens: 300 },
    },
    suggestMessages: {
      attemptTimeoutMs: 6000,
      totalBudgetMs: 12000,
      maxAttempts: 2,
      cacheTtlSeconds: 86400,
      pricing: { inputPerMillion: 0.4, outputPerMillion: 1.6 },
    },
    rateLimit: { max: 10, windowSeconds: 60 },
  });
});

test('uses the fake provider and leaves out pricing when prices are empty', () => {
  stubParams({
    LLM_PROVIDER: 'fake',
    FAKE_LLM_MODE: 'timeout',
    OPENAI_INPUT_USD_PER_1M: '',
  });

  const config = loadConfig();

  expect(config.llm).toEqual({ provider: 'fake', fakeMode: 'timeout' });
  expect(config.suggestMessages.pricing).toBeUndefined();
});

test('names the param that has an invalid value', () => {
  stubParams({ LLM_PROVIDER: 'gemini' });

  expect(loadConfig).toThrow(/LLM_PROVIDER/);
});
