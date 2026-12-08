import { z } from "zod";
import type { Message } from "./suggestion.js";

export const MAX_MESSAGE_CHARS = 180;

/** Counts `.`, `!` or `?` followed by a space or the end of the string (SPEC §6.4). */
export function countSentences(text: string): number {
  return text.match(/[.!?](?=\s|$)/g)?.length ?? 0;
}

export const MessageSchema = z
  .string()
  .trim()
  .min(10)
  .max(MAX_MESSAGE_CHARS)
  .refine((m) => countSentences(m) <= 2, "more than 2 sentences")
  .refine((m) => !/[[\]{}<>#*`]/.test(m), "placeholder or markup");

const EDGE_QUOTES = /^["'“”‘’«»]+|["'“”‘’«»]+$/g;

export function stripQuotes(text: string): string {
  return text.trim().replace(EDGE_QUOTES, "").trim();
}

const dedupeKey = (message: Message) => message.toLowerCase().replace(/\s+/g, " ");

/** Keeps the valid messages, without case or whitespace duplicates, in their original order. */
export function filterMessages(raw: readonly string[]): Message[] {
  const unique = new Map<string, Message>();
  for (const candidate of raw) {
    const parsed = MessageSchema.safeParse(stripQuotes(candidate));
    if (!parsed.success) continue;
    const key = dedupeKey(parsed.data);
    if (!unique.has(key)) unique.set(key, parsed.data);
  }
  return [...unique.values()];
}
