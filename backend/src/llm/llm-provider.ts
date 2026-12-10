/** A prompt split into fixed instructions and the user's data. */
export type Prompt = {
  instructions: string;
  input: string;
};

/** What a single model call produced, before any validation. */
export type LlmResult = { kind: "text"; text: string } | { kind: "refusal"; refusal: string };

export type GenerateOptions = {
  signal?: AbortSignal;
};

/**
 * One raw call to a language model. Implementations do no retries, validation or fallback:
 * the suggestion service owns those policies.
 */
export interface LlmProvider {
  generate(prompt: Prompt, options?: GenerateOptions): Promise<LlmResult>;
}
