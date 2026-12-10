import { setTimeout as sleep } from "node:timers/promises";

import { LlmProviderError, type LlmProvider, type Prompt } from "../llm/llm-provider.js";
import { dropRepeats } from "./dedupe.js";
import { fallbackSuggestions } from "./fallback.js";
import {
  InMemoryMessageBank,
  newMessageId,
  type Message,
  type MessageBank,
} from "./message-bank.js";
import { presetPair, type PresetPair } from "./presets.js";
import { ANGLES, buildSuggestionsPrompt } from "./prompt.js";
import {
  llmSuggestionsSchema,
  type SuggestionsRequest,
  type SuggestionsResponse,
} from "./schemas.js";

export type SuggestionService = {
  suggest(request: SuggestionsRequest): Promise<SuggestionsResponse>;
};

export type ServiceLogger = {
  info(details: object, message: string): void;
  warn(details: object, message: string): void;
};

/** Returns a number in [0, 1), like Math.random. Injected so tests can pick deterministically. */
export type Random = () => number;

const SUGGESTION_COUNT = 3;

export type LlmCallPolicy = {
  /** Time allowed for one model call. */
  attemptTimeoutMs: number;
  /** Time allowed for all attempts together. */
  totalBudgetMs: number;
  /** Pause before the retry. */
  retryDelayMs: number;
};

export const DEFAULT_LLM_CALL_POLICY: LlmCallPolicy = {
  attemptTimeoutMs: 8_000,
  totalBudgetMs: 10_000,
  retryDelayMs: 250,
};

export class InvalidLlmOutputError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "InvalidLlmOutputError";
  }
}

type SuggestionServiceOptions = {
  llm: LlmProvider;
  logger: ServiceLogger;
  policy?: LlmCallPolicy;
  bank?: MessageBank;
  random?: Random;
};

/**
 * Suggests three messages the person has not seen yet, and never fails.
 *
 * - Preset pairs are served from the shared message bank while it has three unseen messages,
 *   without calling the LLM. Otherwise the LLM writes new ones, which are checked for repeats
 *   against the bank and added to it.
 * - Free text always goes to the LLM, and its messages are never stored.
 * - Any LLM problem (timeout, provider error, refusal, invalid output) is logged and answered
 *   with curated fallback messages, which are never stored either.
 */
export function createSuggestionService({
  llm,
  logger,
  policy = DEFAULT_LLM_CALL_POLICY,
  bank = new InMemoryMessageBank(),
  random = Math.random,
}: SuggestionServiceOptions): SuggestionService {
  /** Up to `count` messages, in random order. */
  function pick(messages: Message[], count: number): Message[] {
    const pool = [...messages];
    const picked: Message[] = [];
    while (picked.length < count && pool.length > 0) {
      picked.push(...pool.splice(Math.floor(random() * pool.length), 1));
    }
    return picked;
  }

  function drawAngle() {
    return ANGLES[Math.floor(random() * ANGLES.length)] ?? ANGLES[0];
  }

  async function attempt(prompt: Prompt, timeoutMs: number): Promise<string[]> {
    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new LlmProviderError("timeout", `No answer within ${timeoutMs} ms`));
      }, timeoutMs);
    });

    try {
      const result = await Promise.race([
        llm.generate(prompt, { signal: controller.signal }),
        timeout,
      ]);
      if (result.kind === "refusal") {
        throw new InvalidLlmOutputError(`Model refused: ${result.refusal}`);
      }
      return parseSuggestions(result.text);
    } finally {
      clearTimeout(timer);
    }
  }

  /** At most two attempts: the retry happens only for a transient error with budget left. */
  async function generateWithRetry(prompt: Prompt): Promise<string[]> {
    const deadline = Date.now() + policy.totalBudgetMs;
    try {
      return await attempt(prompt, Math.min(policy.attemptTimeoutMs, policy.totalBudgetMs));
    } catch (error) {
      if (!isTransient(error) || deadline - Date.now() <= policy.retryDelayMs) throw error;
      logger.warn({ err: error }, "LLM call failed; retrying once");
      await sleep(policy.retryDelayMs);
      return attempt(prompt, Math.min(policy.attemptTimeoutMs, deadline - Date.now()));
    }
  }

  // The bank is an optimization: when its store fails, the request goes on without it
  // (read as empty, skip storing) instead of falling back to standard messages.
  async function readBank(pairKey: string): Promise<Message[]> {
    try {
      return await bank.list(pairKey);
    } catch (error) {
      logger.warn({ err: error }, "Message bank read failed; asking the LLM");
      return [];
    }
  }

  async function writeBank(pairKey: string, messages: Message[]): Promise<void> {
    try {
      await bank.add(pairKey, messages);
    } catch (error) {
      logger.warn({ err: error }, "Message bank write failed; serving without storing");
    }
  }

  async function suggestForPreset(
    pair: PresetPair,
    seen: ReadonlySet<string>,
  ): Promise<SuggestionsResponse> {
    const banked = await readBank(pair.key);
    const unseen = banked.filter((message) => !seen.has(message.id));
    if (unseen.length >= SUGGESTION_COUNT) {
      return { suggestions: pick(unseen, SUGGESTION_COUNT), source: "bank" };
    }

    const written = await generateWithRetry(buildSuggestionsPrompt(pair, drawAngle()));
    const fresh = dropRepeats(
      written,
      banked.map((message) => message.text),
    ).map((text) => ({ id: newMessageId(), text }));
    await writeBank(pair.key, fresh);

    // Repeats were dropped: fill up with unseen messages first, then with seen ones.
    const fill = [...pick(unseen, SUGGESTION_COUNT), ...pick(banked, SUGGESTION_COUNT)];
    const suggestions = uniqueById([...fresh, ...fill]).slice(0, SUGGESTION_COUNT);
    return { suggestions, source: fresh.length > 0 ? "llm" : "bank" };
  }

  /** Free text is never stored: each request gets its own messages from the LLM. */
  async function suggestForFreeText(request: {
    occasion: string;
    relationship: string;
  }): Promise<SuggestionsResponse> {
    const written = await generateWithRetry(buildSuggestionsPrompt(request, drawAngle()));
    return {
      suggestions: written.map((text) => ({ id: newMessageId(), text })),
      source: "llm",
    };
  }

  return {
    async suggest({ occasion, relationship, seen }) {
      const pair = presetPair(occasion, relationship);
      try {
        const response = pair
          ? await suggestForPreset(pair, new Set(seen))
          : await suggestForFreeText({ occasion, relationship });
        logger.info(
          { source: response.source, pair: pair?.key ?? "free text" },
          "Suggestions served",
        );
        return response;
      } catch (error) {
        logger.warn({ err: error, reason: failureReason(error) }, "LLM failed; serving fallback");
        return { suggestions: fallbackSuggestions(occasion, seen), source: "fallback" };
      }
    },
  };
}

function uniqueById(messages: Message[]): Message[] {
  return [...new Map(messages.map((message) => [message.id, message])).values()];
}

function isTransient(error: unknown): boolean {
  return error instanceof LlmProviderError && error.transient;
}

function failureReason(error: unknown): string {
  if (error instanceof LlmProviderError) return error.reason;
  if (error instanceof InvalidLlmOutputError) return "invalid_output";
  return "unknown";
}

function parseSuggestions(text: string): string[] {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new InvalidLlmOutputError("Model output is not valid JSON", { cause: error });
  }
  const parsed = llmSuggestionsSchema.safeParse(json);
  if (!parsed.success) {
    throw new InvalidLlmOutputError("Model output does not match the schema", {
      cause: parsed.error,
    });
  }
  return parsed.data.suggestions;
}
