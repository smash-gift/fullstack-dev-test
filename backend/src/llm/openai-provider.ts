import OpenAI from "openai";

import type { GenerateOptions, LlmProvider, LlmResult, Prompt } from "./llm-provider.js";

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

export class OpenAiIncompleteResponseError extends Error {
  constructor(reason: string | undefined) {
    super(`OpenAI response incomplete: ${reason ?? "unknown reason"}`);
    this.name = "OpenAiIncompleteResponseError";
  }
}

/** Thin adapter over the OpenAI Responses API. */
export function createOpenAiProvider({ apiKey, model }: OpenAiProviderOptions): LlmProvider {
  // The suggestion service owns retries and timeouts, so the SDK must not add its own.
  const client = new OpenAI({ apiKey, maxRetries: 0 });

  return {
    async generate(prompt: Prompt, options: GenerateOptions = {}): Promise<LlmResult> {
      const response = await client.responses.create(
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
      );

      if (response.status === "incomplete") {
        throw new OpenAiIncompleteResponseError(response.incomplete_details?.reason);
      }

      for (const item of response.output) {
        if (item.type !== "message") continue;
        for (const part of item.content) {
          if (part.type === "refusal") return { kind: "refusal", refusal: part.refusal };
        }
      }

      return { kind: "text", text: response.output_text };
    },
  };
}
