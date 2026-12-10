import { LlmProviderError, type LlmProvider } from "./llm-provider.js";

/**
 * Stands in for the model when no API key is configured. Every call fails as `not_configured`,
 * so the suggestion service serves fallback suggestions and the app runs end to end without a key.
 */
export function createUnconfiguredProvider(): LlmProvider {
  return {
    async generate() {
      throw new LlmProviderError("not_configured", "No LLM API key is configured");
    },
  };
}
