import type OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import type {
  GeneratedMessages,
  MessageGenerator,
} from '../../application/ports/message-generator.port.js';
import type { GiftRequest } from '../../domain/gift-request.js';
import { LlmInvalidOutputError } from '../../domain/llm.errors.js';
import { toLlmError } from './openai-error.mapper.js';
import type { OpenAiSettings } from './openai.types.js';
import {
  buildInput,
  outputSchema,
  PROMPT_VERSION,
} from './prompts/gift-message.v1.js';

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
    const response = await this.call(request, signal);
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

  private async call(request: GiftRequest, signal: AbortSignal) {
    try {
      return await this.client.responses.parse(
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
  }
}
