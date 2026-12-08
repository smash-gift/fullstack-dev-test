import type { Category } from "@gift/contracts";

export type Occasion = string;
export type Relationship = string;
export type Message = string;

export type SuggestionResult =
  | { source: "llm"; suggestions: Message[] }
  | { source: "fallback"; suggestions: Message[]; category: Category };
