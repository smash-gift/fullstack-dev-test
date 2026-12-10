import { randomInt } from "node:crypto";

/** A message with an opaque id, so the client can say which ones it has already seen. */
export type Message = {
  id: string;
  text: string;
};

/**
 * Messages the LLM wrote for each preset pair, shared by every visitor. The more people use a
 * pair, the more messages it has and the fewer LLM calls it needs.
 */
export interface MessageBank {
  /** The pair's messages, oldest first. */
  list(pairKey: string): Promise<Message[]>;
  /** Appends messages; past the cap, the oldest ones are dropped. */
  add(pairKey: string, messages: Message[]): Promise<void>;
}

export type MessageBankPolicy = {
  /** Most messages kept for one pair. */
  maxPerPair: number;
};

export const DEFAULT_MESSAGE_BANK_POLICY: MessageBankPolicy = { maxPerPair: 100 };

/** One bank per process. A shared store (Redis) lets several instances share it. */
export class InMemoryMessageBank implements MessageBank {
  private readonly pairs = new Map<string, Message[]>();

  constructor(private readonly policy: MessageBankPolicy = DEFAULT_MESSAGE_BANK_POLICY) {}

  async list(pairKey: string): Promise<Message[]> {
    return [...(this.pairs.get(pairKey) ?? [])];
  }

  async add(pairKey: string, messages: Message[]): Promise<void> {
    const kept = [...(this.pairs.get(pairKey) ?? []), ...messages].slice(-this.policy.maxPerPair);
    this.pairs.set(pairKey, kept);
  }
}

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** A random, opaque base62 id. It carries no meaning: the bank key says which pair it belongs to. */
export function newMessageId(length = 10): string {
  return Array.from({ length }, () => BASE62[randomInt(BASE62.length)]).join("");
}
