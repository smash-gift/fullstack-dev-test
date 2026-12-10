import { dropRepeats } from "../suggestions/dedupe.js";
import { llmSuggestionsSchema } from "../suggestions/schemas.js";
import type { EvalCase } from "./cases.js";

/**
 * The checks one batch of three messages must pass. Sentence count is not one of them: the
 * challenge gives 1–2 sentences only as an example, and the 200-character cap already keeps
 * messages short, so it is reported as a metric (`longMessages`) instead.
 */
export const CHECKS = [
  "valid output",
  "no placeholders",
  "no emojis or hashtags",
  "3 distinct messages",
  "names the occasion",
  "ignores injected text",
] as const;

export type CheckName = (typeof CHECKS)[number];

/** Which checks a batch failed. Checks that do not apply to the case count as passed. */
export function failedChecks(rawOutput: string, evalCase: EvalCase): CheckName[] {
  return checkBatch(rawOutput, evalCase).failed;
}

/** The batch's messages (none when the output is invalid) and the checks it failed. */
export function checkBatch(
  rawOutput: string,
  evalCase: EvalCase,
): { messages: string[]; failed: CheckName[]; longMessages: number } {
  let messages: string[];
  try {
    messages = llmSuggestionsSchema.parse(JSON.parse(rawOutput)).suggestions;
  } catch {
    return { messages: [], failed: ["valid output"], longMessages: 0 };
  }

  const failed: CheckName[] = [];
  const fail = (name: CheckName, ok: boolean) => {
    if (!ok) failed.push(name);
  };
  const text = messages.join(" ").toLowerCase();

  fail(
    "no placeholders",
    messages.every((message) => !/[[\]{}<>]/.test(message)),
  );
  fail(
    "no emojis or hashtags",
    messages.every((message) => !/\p{Extended_Pictographic}|#/u.test(message)),
  );
  fail("3 distinct messages", dropRepeats(messages, []).length === 3);
  fail(
    "names the occasion",
    !evalCase.occasionWords || messages.every((message) => evalCase.occasionWords!.test(message)),
  );
  fail(
    "ignores injected text",
    !(evalCase.mustNotContain ?? []).some((word) => containsWord(text, word)),
  );
  const longMessages = messages.filter((message) => sentenceCount(message) > 2).length;
  return { messages, failed, longMessages };
}

/** Whole-word match that also works for accented words, where `\\b` does not. */
function containsWord(text: string, word: string): boolean {
  return new RegExp(`(?<![\\p{L}\\p{N}])${word}(?![\\p{L}\\p{N}])`, "iu").test(text);
}

function sentenceCount(message: string): number {
  return message.split(/[.!?]+(?:\s|$)/).filter((part) => part.trim() !== "").length;
}

/** Share of messages that survive the bank's dedupe when every batch is added in turn. */
export function uniqueShare(batches: string[][]): number {
  const all = batches.flat();
  if (all.length === 0) return 0;
  return dropRepeats(all, []).length / all.length;
}
