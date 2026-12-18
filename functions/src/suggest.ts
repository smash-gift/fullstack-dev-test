import {
  isLanguage,
  isOccasion,
  isRelationship,
  languageName,
  occasionLabel,
  relationshipLabel,
  type ParsedInput,
} from "./catalog";
import { normalizeCachePart, readSuggestionCache, suggestionCacheKey, writeSuggestionCache } from "./cache";
import { fallbackSuggestions, MAX_MESSAGE_LENGTH } from "./fallback";

export class InputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InputError";
  }
}

export type SuggestResult = {
  suggestions: [string, string, string];
  source: "llm" | "fallback";
};

export type LlmClient = (input: ParsedInput, signal: AbortSignal) => Promise<string[]>;

const DEFAULT_TIMEOUT_MS = 8000;

export function parseInput(raw: unknown): ParsedInput {
  if (!raw || typeof raw !== "object") {
    throw new InputError("Invalid occasion, relationship, or language.");
  }
  const data = raw as Record<string, unknown>;
  const occasion = typeof data.occasion === "string" ? normalizeCachePart(data.occasion) : data.occasion;
  const relationship = typeof data.relationship === "string" ? normalizeCachePart(data.relationship) : data.relationship;
  const language = requestedLanguage(data.language);
  if (!isOccasion(occasion) || !isRelationship(relationship) || !isLanguage(language)) {
    throw new InputError("Invalid occasion, relationship, or language.");
  }
  return { occasion, relationship, language };
}

/** A missing `language` keeps the original `{ occasion, relationship }` call working. */
function requestedLanguage(value: unknown): unknown {
  if (value === undefined) return "pt";
  return typeof value === "string" ? normalizeCachePart(value) : value;
}

export function buildPrompt(input: ParsedInput): string {
  return [
    "Write exactly 3 short gift-card messages.",
    `Occasion: ${occasionLabel(input.language, input.occasion)}`,
    `Relationship: ${relationshipLabel(input.language, input.relationship)}`,
    `Write every message in ${languageName(input.language)}.`,
    `Each message is one or two sentences and has at most ${MAX_MESSAGE_LENGTH} characters.`,
    "Write the way a person would write inside a card: warm, specific, and in full sentences.",
    "Mention the occasion and the relationship inside the sentence. Do not label them, and do not leave the occasion as its own sentence.",
    "Do not number the messages and do not add a title.",
    'Return JSON with this shape: {"suggestions":["...","...","..."]}',
  ].join("\n");
}

export function takeThree(messages: string[]): [string, string, string] | null {
  const cleaned = messages
    .filter((message) => typeof message === "string")
    .map((message) => message.trim())
    .filter((message) => message.length > 0 && message.length <= MAX_MESSAGE_LENGTH);
  if (cleaned.length < 3) return null;
  return [cleaned[0], cleaned[1], cleaned[2]];
}

export async function suggestMessages(
  raw: unknown,
  callLlm: LlmClient,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<SuggestResult> {
  const input = parseInput(raw);
  const key = suggestionCacheKey(input);
  const cached = readSuggestionCache(key);
  if (cached) return { suggestions: cached, source: "llm" };
  try {
    const messages = await withTimeout(input, callLlm, timeoutMs);
    const suggestions = takeThree(messages);
    if (!suggestions) return { suggestions: fallbackSuggestions(input), source: "fallback" };
    writeSuggestionCache(key, suggestions);
    return { suggestions, source: "llm" };
  } catch (error) {
    console.error("suggestMessages fallback", describeFailure(error));
    return { suggestions: fallbackSuggestions(input), source: "fallback" };
  }
}

function withTimeout(input: ParsedInput, callLlm: LlmClient, timeoutMs: number): Promise<string[]> {
  const signal = AbortSignal.timeout(timeoutMs);
  let timer: ReturnType<typeof setTimeout> | undefined;
  return new Promise<string[]>((resolve, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), timeoutMs);
    callLlm(input, signal).then(resolve, reject);
  }).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function describeFailure(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "unknown";
}
