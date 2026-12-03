import { LlmError, type LlmProvider } from "./provider.js";

export class UnconfiguredProvider implements LlmProvider {
  readonly name = "unconfigured";

  async generateSuggestions(): Promise<string[]> {
    throw new LlmError("not_configured", "OPENAI_API_KEY is not set");
  }
}
