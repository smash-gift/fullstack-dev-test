import {
  defineInt,
  defineSecret,
  defineString,
} from 'firebase-functions/params';
import { z } from 'zod';
import type { SuggestMessagesConfig } from '../../application/suggest-messages.js';
import type { RateLimitSettings } from '../fixed-window.js';
import { FAKE_MODES, type FakeMode } from '../llm/fake-generator.js';
import type { OpenAiSettings } from '../llm/openai-generator.js';

export const openAiApiKey = defineSecret('OPENAI_API_KEY');

const llmProvider = defineString('LLM_PROVIDER', { default: 'openai' });
const fakeLlmMode = defineString('FAKE_LLM_MODE', { default: 'ok' });
// No default: the model is chosen where it is deployed.
const openAiModel = defineString('OPENAI_MODEL');
// Strings: there is no float param.
const openAiTemperature = defineString('OPENAI_TEMPERATURE', {
  default: '0.8',
});
const openAiInputUsdPer1M = defineString('OPENAI_INPUT_USD_PER_1M', {
  default: '',
});
const openAiOutputUsdPer1M = defineString('OPENAI_OUTPUT_USD_PER_1M', {
  default: '',
});
const openAiMaxOutputTokens = defineInt('OPENAI_MAX_OUTPUT_TOKENS', {
  default: 300,
});
const llmAttemptTimeoutMs = defineInt('LLM_ATTEMPT_TIMEOUT_MS', {
  default: 6000,
});
const llmTotalBudgetMs = defineInt('LLM_TOTAL_BUDGET_MS', { default: 12000 });
const llmMaxAttempts = defineInt('LLM_MAX_ATTEMPTS', { default: 2 });
const cacheTtlSeconds = defineInt('CACHE_TTL_SECONDS', { default: 86400 });
const rateLimitMax = defineInt('RATE_LIMIT_MAX', { default: 10 });
const rateLimitWindowSeconds = defineInt('RATE_LIMIT_WINDOW_SECONDS', {
  default: 60,
});

export interface AppConfig {
  llm:
    | { provider: 'openai'; openAi: OpenAiSettings }
    | { provider: 'fake'; fakeMode: FakeMode };
  suggestMessages: SuggestMessagesConfig;
  rateLimit: RateLimitSettings;
}

// Reads the params at runtime: call it inside the function, not at load.
export function loadConfig(): AppConfig {
  const inputPerMillion = price(openAiInputUsdPer1M);
  const outputPerMillion = price(openAiOutputUsdPer1M);
  return {
    llm: llmConfig(),
    suggestMessages: {
      attemptTimeoutMs: llmAttemptTimeoutMs.value(),
      totalBudgetMs: llmTotalBudgetMs.value(),
      maxAttempts: llmMaxAttempts.value(),
      cacheTtlSeconds: cacheTtlSeconds.value(),
      pricing:
        inputPerMillion === undefined || outputPerMillion === undefined
          ? undefined
          : { inputPerMillion, outputPerMillion },
    },
    rateLimit: {
      max: rateLimitMax.value(),
      windowSeconds: rateLimitWindowSeconds.value(),
    },
  };
}

function llmConfig(): AppConfig['llm'] {
  if (parse(llmProvider, z.enum(['openai', 'fake'])) === 'fake') {
    return {
      provider: 'fake',
      fakeMode: parse(fakeLlmMode, z.enum(FAKE_MODES)),
    };
  }
  return {
    provider: 'openai',
    openAi: {
      model: parse(openAiModel, z.string().min(1)),
      temperature: parse(openAiTemperature, z.coerce.number().min(0).max(2)),
      maxOutputTokens: openAiMaxOutputTokens.value(),
    },
  };
}

type StringParam = ReturnType<typeof defineString>;

function price(param: StringParam): number | undefined {
  return param.value() === ''
    ? undefined
    : parse(param, z.coerce.number().nonnegative());
}

function parse<T>(param: StringParam, schema: z.ZodType<T>): T {
  const result = schema.safeParse(param.value());
  if (!result.success) {
    throw new Error(
      `Invalid param ${param.name}: ${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}
