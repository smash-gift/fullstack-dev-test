import type { Redis } from "ioredis";

import {
  DEFAULT_MESSAGE_BANK_POLICY,
  type Message,
  type MessageBank,
  type MessageBankPolicy,
} from "./message-bank.js";

/**
 * The message bank in Redis: one list per preset pair, oldest first, so every backend instance
 * shares it and it survives restarts. The keyspace is bounded: only preset pairs are stored.
 */
export class RedisMessageBank implements MessageBank {
  constructor(
    private readonly redis: Redis,
    private readonly policy: MessageBankPolicy = DEFAULT_MESSAGE_BANK_POLICY,
    private readonly prefix = "bank:",
  ) {}

  async list(pairKey: string): Promise<Message[]> {
    const entries = await this.redis.lrange(this.key(pairKey), 0, -1);
    return entries.flatMap((entry) => {
      const message = parseMessage(entry);
      return message ? [message] : [];
    });
  }

  async add(pairKey: string, messages: Message[]): Promise<void> {
    if (messages.length === 0) return;
    const key = this.key(pairKey);
    const results = await this.redis
      .multi()
      .rpush(key, ...messages.map((message) => JSON.stringify(message)))
      .ltrim(key, -this.policy.maxPerPair, -1)
      .exec();
    const failed = results?.find(([error]) => error);
    if (!results || failed) throw failed?.[0] ?? new Error("Redis transaction was aborted");
  }

  private key(pairKey: string): string {
    return `${this.prefix}${pairKey}`;
  }
}

function parseMessage(entry: string): Message | undefined {
  try {
    const value: unknown = JSON.parse(entry);
    if (
      typeof value === "object" &&
      value !== null &&
      "id" in value &&
      "text" in value &&
      typeof value.id === "string" &&
      typeof value.text === "string"
    ) {
      return { id: value.id, text: value.text };
    }
  } catch {
    // A corrupt entry is skipped, not fatal.
  }
  return undefined;
}
