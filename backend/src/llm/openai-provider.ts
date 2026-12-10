import OpenAI, {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  APIUserAbortError,
} from "openai";

import {
  LlmProviderError,
  type GenerateOptions,
  type LlmProvider,
  type LlmResult,
  type Prompt,
} from "./llm-provider.js";

/** JSON schema the model must follow (OpenAI Structured Outputs, strict mode). */
const SUGGESTIONS_JSON_SCHEMA = {
  type: "object",
  properties: {
    suggestions: {
      type: "array",
      items: { type: "string" },
      minItems: 3,
      maxItems: 3,
    },
  },
  required: ["suggestions"],
  additionalProperties: false,
} as const;

export type OpenAiProviderOptions = {
  apiKey: string;
  model: string;
};

/** Thin adapter over the OpenAI Responses API. */
export function createOpenAiProvider({ apiKey, model }: OpenAiProviderOptions): LlmProvider {
  // The suggestion service owns retries and timeouts, so the SDK must not add its own.
  const client = new OpenAI({ apiKey, maxRetries: 0 });

  return {
    async generate(prompt: Prompt, options: GenerateOptions = {}): Promise<LlmResult> {
      const response = await client.responses
        .create(
          {
            model,
            instructions: prompt.instructions,
            input: prompt.input,
            temperature: 0.8,
            max_output_tokens: 250,
            text: {
              format: {
                type: "json_schema",
                name: "gift_card_suggestions",
                strict: true,
                schema: SUGGESTIONS_JSON_SCHEMA,
              },
            },
          },
          { signal: options.signal },
        )
        .catch((error: unknown) => {
          throw toProviderError(error);
        });

      if (response.status === "incomplete") {
        const reason = response.incomplete_details?.reason ?? "unknown reason";
        throw new LlmProviderError("incomplete", `OpenAI response incomplete: ${reason}`);
      }

      for (const item of response.output) {
        if (item.type !== "message") continue;
        for (const part of item.content) {
          if (part.type === "refusal") return { kind: "refusal", refusal: part.refusal };
        }
      }

      const usage = response.usage && {
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      };
      return { kind: "text", text: response.output_text, ...(usage && { usage }) };
    },
  };
}

/** Maps OpenAI SDK errors to provider-neutral failures. Caller aborts pass through untouched. */
function toProviderError(error: unknown): unknown {
  if (error instanceof APIUserAbortError) return error;
  if (error instanceof APIConnectionTimeoutError) {
    return new LlmProviderError("timeout", error.message, { cause: error });
  }
  if (error instanceof APIConnectionError) {
    return new LlmProviderError("network", error.message, { cause: error });
  }
  if (error instanceof APIError && typeof error.status === "number") {
    return new LlmProviderError(reasonForStatus(error.status), error.message, { cause: error });
  }
  return error;
}

function reasonForStatus(status: number) {
  if (status === 429) return "rate_limited";
  if (status === 401 || status === 403) return "auth";
  if (status >= 500) return "server_error";
  return "bad_request";
}
