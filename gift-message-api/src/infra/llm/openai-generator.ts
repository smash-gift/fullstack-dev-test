import OpenAI, {
  APIConnectionError,
  APIError,
  InternalServerError,
  RateLimitError,
} from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import { z } from 'zod';
import type {
  GeneratedMessages,
  MessageGenerator,
} from '../../application/ports.js';
import {
  LlmConfigurationError,
  LlmInvalidOutputError,
  LlmRateLimitedError,
  LlmTimeoutError,
  LlmUnavailableError,
  type LlmError,
} from '../../domain/errors.js';
import type { GiftRequest } from '../../domain/gift-request.js';
import {
  buildInput,
  outputSchema,
  PROMPT_VERSION,
} from './prompts/gift-message.v1.js';

export interface OpenAiSettings {
  model: string;
  temperature: number;
  maxOutputTokens: number;
}

export class OpenAiGenerator implements MessageGenerator {
  readonly promptVersion = PROMPT_VERSION;

  constructor(
    private readonly client: OpenAI,
    private readonly settings: OpenAiSettings,
  ) {}

  async generate(
    request: GiftRequest,
    { signal }: { signal: AbortSignal },
  ): Promise<GeneratedMessages> {
    let response;
    try {
      response = await this.client.responses.parse(
        {
          model: this.settings.model,
          temperature: this.settings.temperature,
          max_output_tokens: this.settings.maxOutputTokens,
          store: false,
          input: buildInput(request),
          text: { format: zodTextFormat(outputSchema, 'gift_messages') },
        },
        // Retries belong to the use case, which keeps them within the budget.
        { signal, maxRetries: 0 },
      );
    } catch (error) {
      throw toLlmError(error, signal) ?? error;
    }

    const output = response.output_parsed;
    if (!output) {
      throw new LlmInvalidOutputError(
        response.incomplete_details?.reason ?? 'no parsed output',
      );
    }
    return {
      texts: output.messages,
      model: response.model,
      usage: response.usage && {
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      },
    };
  }
}

function toLlmError(error: unknown, signal: AbortSignal): LlmError | undefined {
  const options = { cause: error };
  // The signal is the attempt's timeout.
  if (signal.aborted) return new LlmTimeoutError(options);
  if (error instanceof SyntaxError || error instanceof z.ZodError) {
    return new LlmInvalidOutputError('not the requested schema', options);
  }
  if (error instanceof RateLimitError) {
    // An account out of credit also gets a 429, but waiting does not fix it.
    return error.code === 'insufficient_quota'
      ? new LlmConfigurationError(options)
      : new LlmRateLimitedError(retryAfterMs(error.headers), options);
  }
  if (
    error instanceof InternalServerError ||
    error instanceof APIConnectionError ||
    // Request and lock timeouts: transient, as the SDK itself treats them.
    (error instanceof APIError && [408, 409].includes(Number(error.status)))
  ) {
    return new LlmUnavailableError(options);
  }
  // Any other answer from the API is a 4xx.
  if (error instanceof APIError && error.status !== undefined) {
    return new LlmConfigurationError(options);
  }
  return undefined;
}

function retryAfterMs(headers: Headers): number | undefined {
  const ms = Number(headers.get('retry-after-ms'));
  if (ms > 0) return ms;
  const seconds = Number(headers.get('retry-after'));
  return seconds > 0 ? seconds * 1000 : undefined;
}
