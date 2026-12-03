import OpenAI, { APIConnectionError, APIConnectionTimeoutError, APIError, APIUserAbortError } from "openai";
import type { SuggestionRequest } from "../suggestions/schemas.js";
import { parseOutput } from "./output.js";
import { LlmError, type LlmProvider } from "./provider.js";
import { buildUserPrompt, RESPONSE_JSON_SCHEMA, SYSTEM_PROMPT } from "./prompt.js";

export class OpenAIProvider implements LlmProvider {
  readonly name = "openai";
  private readonly client: OpenAI;

  constructor(
    apiKey: string,
    private readonly model: string,
  ) {
    this.client = new OpenAI({ apiKey, maxRetries: 0 });
  }

  async generateSuggestions(input: SuggestionRequest, signal: AbortSignal): Promise<string[]> {
    let response: OpenAI.Responses.Response;
    try {
      response = await this.client.responses.create(
        {
          model: this.model,
          instructions: SYSTEM_PROMPT,
          input: buildUserPrompt(input),
          text: {
            format: { type: "json_schema", name: "gift_card_suggestions", strict: true, schema: RESPONSE_JSON_SCHEMA },
          },
          reasoning: { effort: "none" },
          max_output_tokens: 512,
          store: false,
        },
        { signal },
      );
    } catch (error) {
      throw toLlmError(error, signal);
    }

    if (response.status !== "completed") {
      throw new LlmError("invalid_output", `Model response is ${response.status}`);
    }
    return parseOutput(response.output_text);
  }
}

function toLlmError(error: unknown, signal: AbortSignal): LlmError {
  if (signal.aborted || error instanceof APIUserAbortError || error instanceof APIConnectionTimeoutError) {
    return new LlmError("timeout", "LLM request timed out", { cause: error });
  }
  if (error instanceof APIConnectionError) return new LlmError("network", "LLM request failed", { cause: error });
  if (error instanceof APIError && typeof error.status === "number") {
    if (error.status === 429) return new LlmError("rate_limited", "LLM rate limit exceeded", { cause: error });
    if (error.status >= 500) return new LlmError("server_error", `LLM server error ${error.status}`, { cause: error });
    return new LlmError("client_error", `LLM rejected request (${error.status})`, { cause: error });
  }
  return new LlmError("unexpected", "Unexpected LLM error", { cause: error });
}
