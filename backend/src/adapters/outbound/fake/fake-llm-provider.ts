import type { LlmProvider } from "../../../application/ports/llm-provider.js";

// Fixed output for E2E runs (LLM_PROVIDER=fake). Every message passes the §6.4 rules.
const MESSAGES = [
  "Wishing you all the joy this moment can bring. You truly deserve it.",
  "A little something to make you smile. Enjoy every bit of it!",
  "Thinking of you today.",
];

export function createFakeLlmProvider(): LlmProvider {
  return {
    generate: async () => ({ ok: true, value: [...MESSAGES] }),
  };
}
