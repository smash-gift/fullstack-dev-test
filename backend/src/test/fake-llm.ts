import type { GenerateOptions, LlmProvider, LlmResult, Prompt } from "../llm/llm-provider.js";

/** A scripted LlmProvider that records every prompt it receives. */
export function fakeLlm(
  respond: (prompt: Prompt, signal?: AbortSignal) => LlmResult | Promise<LlmResult>,
) {
  const calls: Prompt[] = [];
  const llm: LlmProvider = {
    async generate(prompt: Prompt, options: GenerateOptions = {}) {
      calls.push(prompt);
      return respond(prompt, options.signal);
    },
  };
  return { llm, calls };
}

export const threeSuggestions = [
  "Happy birthday! Wishing you a year full of laughter and good friends.",
  "Another year older, still the best company. Have a fantastic birthday!",
  "Cheers to you on your birthday. May this year bring everything you hope for.",
];

export function textResult(value: unknown): LlmResult {
  return { kind: "text", text: JSON.stringify(value) };
}

/** The texts of a suggestions response, in the order they were served. */
export function textsOf(body: { suggestions: { text: string }[] }): string[] {
  return body.suggestions.map((suggestion) => suggestion.text);
}

/** The ids of a suggestions response. */
export function idsOf(body: { suggestions: { id: string }[] }): string[] {
  return body.suggestions.map((suggestion) => suggestion.id);
}
