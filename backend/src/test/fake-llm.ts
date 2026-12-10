import type { LlmProvider, LlmResult, Prompt } from "../llm/llm-provider.js";

/** A scripted LlmProvider that records every prompt it receives. */
export function fakeLlm(respond: (prompt: Prompt) => LlmResult | Promise<LlmResult>) {
  const calls: Prompt[] = [];
  const llm: LlmProvider = {
    async generate(prompt) {
      calls.push(prompt);
      return respond(prompt);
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
