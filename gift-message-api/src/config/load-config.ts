import { z } from 'zod';
import type { Pricing } from '../modules/suggestions/application/suggest-messages.types.js';
import { FAKE_MODES } from '../modules/suggestions/infra/fake/fake-generator.types.js';
import type { AppConfig, LlmConfig } from './app-config.types.js';
import { params } from './params.js';

type StringParam = (typeof params)['llmProvider'];

// Reads the params at runtime: call it inside the function, not at load.
export function loadConfig(): AppConfig {
  return {
    llm: llmConfig(),
    suggestMessages: {
      attemptTimeoutMs: params.llmAttemptTimeoutMs.value(),
      totalBudgetMs: params.llmTotalBudgetMs.value(),
      maxAttempts: params.llmMaxAttempts.value(),
      cacheTtlSeconds: params.cacheTtlSeconds.value(),
      pricing: pricing(),
    },
    rateLimit: {
      max: params.rateLimitMax.value(),
      windowSeconds: params.rateLimitWindowSeconds.value(),
    },
  };
}

function llmConfig(): LlmConfig {
  const provider = parse(params.llmProvider, z.enum(['openai', 'fake']));
  if (provider === 'fake') {
    return {
      provider,
      fakeMode: parse(params.fakeLlmMode, z.enum(FAKE_MODES)),
    };
  }
  return {
    provider,
    openAi: {
      model: parse(params.openAiModel, z.string().min(1)),
      temperature: parse(
        params.openAiTemperature,
        z.coerce.number().min(0).max(2),
      ),
      maxOutputTokens: params.openAiMaxOutputTokens.value(),
    },
  };
}

// Only with both prices: half a price would log a wrong cost.
function pricing(): Pricing | undefined {
  const inputPerMillion = price(params.openAiInputUsdPer1M);
  const outputPerMillion = price(params.openAiOutputUsdPer1M);
  if (inputPerMillion === undefined || outputPerMillion === undefined) {
    return undefined;
  }
  return { inputPerMillion, outputPerMillion };
}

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
