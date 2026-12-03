import { llmOutputSchema } from "../suggestions/schemas.js";
import { LlmError } from "./provider.js";

export function parseOutput(text: string | undefined): string[] {
  if (!text) throw new LlmError("invalid_output", "Empty response from model");

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new LlmError("invalid_output", "Model response is not valid JSON", { cause: error });
  }

  const parsed = llmOutputSchema.safeParse(json);
  if (!parsed.success) {
    throw new LlmError("invalid_output", "Model response does not match schema", { cause: parsed.error });
  }
  return parsed.data.suggestions;
}
