import { z } from "zod";

// Sent to Gemini (minItems/maxItems are enforced by the API; string length is not), SPEC §6.4.
export const LlmOutputSchema = z.object({
  suggestions: z.array(z.string().describe("A gift card message, 1 or 2 sentences")).min(2).max(3),
});
