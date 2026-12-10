import { randomUUID } from "node:crypto";

import { Redis } from "ioredis";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { LlmProviderError, type LlmResult } from "./llm/llm-provider.js";
import { fallbackSuggestions } from "./suggestions/fallback.js";
import { InMemoryMessageBank, type MessageBank } from "./suggestions/message-bank.js";
import { RedisMessageBank } from "./suggestions/redis-message-bank.js";
import { fakeLlm, idsOf, textResult, textsOf } from "./test/fake-llm.js";
import { authHeaders, buildTestApp } from "./test/test-app.js";

const BATCHES = [
  [
    "Happy birthday! Wishing you a year full of laughter and good friends.",
    "Another year older, still the best company. Have a fantastic birthday!",
    "Cheers to you on your birthday. May this year bring everything you hope for.",
  ],
  [
    "May your birthday be as bright and joyful as the friendship we share.",
    "Here's to cake, candles and celebrating the wonderful person you are.",
    "Hope today brings you sunshine, surprises and all your favorite things.",
  ],
  [
    "Some friends become family. Happy birthday to one of mine.",
    "Wishing you a day full of smiles and a year full of adventures.",
    "Thanks for every laugh this year. Enjoy your special day!",
  ],
];

/** An LLM that writes the next batch on each call. */
function batches(list: string[][] = BATCHES) {
  let call = 0;
  return (): LlmResult => textResult({ suggestions: list[call++ % list.length] });
}

type MakeBank = (maxPerPair: number) => MessageBank;

// Every bank test runs against the in-memory bank, and against Redis too when REDIS_URL is set
// (CI runs a Redis service), so both stores keep the same behavior.
const redisUrl = process.env.REDIS_URL;
const redis = redisUrl ? new Redis(redisUrl, { lazyConnect: true }) : undefined;
const testPrefix = `test-${randomUUID()}:`;

const STORES: [string, MakeBank][] = [
  ["in memory", (maxPerPair) => new InMemoryMessageBank({ maxPerPair })],
  ...(redis
    ? [
        [
          "Redis",
          (maxPerPair: number) =>
            new RedisMessageBank(redis, { maxPerPair }, `${testPrefix}${randomUUID()}:`),
        ] satisfies [string, MakeBank],
      ]
    : []),
];

let makeBank: MakeBank = STORES[0]![1];

afterAll(async () => {
  if (!redis) return;
  const keys = await redis.keys(`${testPrefix}*`);
  if (keys.length > 0) await redis.del(...keys);
  await redis.quit();
});

function setup(respond: Parameters<typeof fakeLlm>[0] = batches(), maxPerPair = 100) {
  const fake = fakeLlm(respond);
  const app = buildTestApp({
    llm: fake.llm,
    messageBank: makeBank(maxPerPair),
    llmCallPolicy: { attemptTimeoutMs: 50, totalBudgetMs: 100, retryDelayMs: 0 },
  });
  async function ask(occasion: string, relationship: string, seen?: string[]) {
    const response = await app.inject({
      method: "POST",
      url: "/v1/suggestions",
      headers: authHeaders,
      payload: { occasion, relationship, ...(seen && { seen }) },
    });
    return response.json<{ source: string; suggestions: { id: string; text: string }[] }>();
  }
  return { ask, calls: fake.calls, app };
}

const sorted = (texts: string[]) => texts.toSorted();

describe.each(STORES)("message bank (%s)", (_store, make) => {
  beforeAll(() => {
    makeBank = make;
  });

  it("serves a preset pair from the bank on the next request, without calling the LLM", async () => {
    const { ask, calls } = setup();

    const first = await ask("Birthday", "Friend");
    const second = await ask("Birthday", "Friend");

    expect(first.source).toBe("llm");
    expect(second.source).toBe("bank");
    expect(sorted(textsOf(second))).toEqual(sorted(BATCHES[0]!));
    expect(calls).toHaveLength(1);
  });

  it("shares the bank between people, also when the preset is typed by hand", async () => {
    const { ask, calls } = setup();

    await ask("Thank you", "Colleague");
    const typed = await ask("  thank   YOU ", "colleague");

    expect(typed.source).toBe("bank");
    expect(calls).toHaveLength(1);
  });

  it("keeps different pairs apart", async () => {
    const { ask, calls } = setup();

    await ask("Birthday", "Friend");
    await ask("Birthday", "Parent");

    expect(calls).toHaveLength(2);
  });

  it("asks the LLM for new messages once every banked one was seen, and banks them", async () => {
    const { ask, calls } = setup();

    const first = await ask("Birthday", "Friend");
    const second = await ask("Birthday", "Friend", idsOf(first));

    expect(second.source).toBe("llm");
    expect(sorted(textsOf(second))).toEqual(sorted(BATCHES[1]!));
    expect(calls).toHaveLength(2);

    // Someone who saw only the first three now gets the other three from the bank.
    const third = await ask("Birthday", "Friend", idsOf(first));
    expect(third.source).toBe("bank");
    expect(sorted(textsOf(third))).toEqual(sorted(BATCHES[1]!));
    expect(calls).toHaveLength(2);
  });

  it("never sends the seen messages to the LLM, only the occasion and relationship", async () => {
    const { ask, calls } = setup();

    const first = await ask("Birthday", "Friend");
    await ask("Birthday", "Friend", idsOf(first));

    expect(JSON.parse(calls[1]!.input)).toEqual({ occasion: "Birthday", relationship: "Friend" });
    for (const text of BATCHES[0]!) expect(calls[1]!.instructions).not.toContain(text);
  });

  it("drops LLM messages that repeat banked ones, even with other casing or punctuation", async () => {
    const repeats = [
      "HAPPY BIRTHDAY!! Wishing you a year full of laughter and good friends",
      "Another year older, still the best company. Have a fantastic birthday!",
      "A brand new message that nobody has read before today.",
    ];
    const { ask, calls } = setup(batches([BATCHES[0]!, repeats]));

    const first = await ask("Birthday", "Friend");
    const second = await ask("Birthday", "Friend", idsOf(first));

    expect(calls).toHaveLength(2);
    expect(textsOf(second)[0]).toBe("A brand new message that nobody has read before today.");
    // Filled up with banked messages, so there are still three.
    expect(second.suggestions).toHaveLength(3);
    // Only the new message was banked: the next fresh visitor sees 4 distinct messages at most.
    const everyone = new Set([...textsOf(first), ...textsOf(second)]);
    expect(everyone.size).toBe(4);
  });

  it("drops the oldest messages past the cap for a pair", async () => {
    const { ask } = setup(batches(), 3);

    const first = await ask("Birthday", "Friend");
    await ask("Birthday", "Friend", idsOf(first)); // cap 3: the first batch is dropped

    const fresh = await ask("Birthday", "Friend");
    expect(fresh.source).toBe("bank");
    expect(sorted(textsOf(fresh))).toEqual(sorted(BATCHES[1]!));
  });

  it("never stores messages for free text: each request asks the LLM", async () => {
    const { ask, calls } = setup();

    const first = await ask("Retirement party", "Friend");
    const second = await ask("Retirement party", "Friend");

    expect(first.source).toBe("llm");
    expect(second.source).toBe("llm");
    expect(calls).toHaveLength(2);
  });

  it("never stores fallback messages, so the next request asks the LLM again", async () => {
    let failing = true;
    const { ask, calls } = setup(() => {
      if (failing) throw new LlmProviderError("server_error", "down");
      return textResult({ suggestions: BATCHES[0] });
    });

    const first = await ask("Birthday", "Friend");
    failing = false;
    const second = await ask("Birthday", "Friend");

    expect(first.source).toBe("fallback");
    expect(second.source).toBe("llm");
    expect(calls).toHaveLength(3); // the failed call, its retry, then the new call
  });

  it("serves other fallback messages when the seen ones are fallback messages", async () => {
    const { ask } = setup(() => {
      throw new LlmProviderError("server_error", "down");
    });

    const first = await ask("Birthday", "Friend");
    const second = await ask("Birthday", "Friend", idsOf(first));

    expect(first.suggestions).toEqual(fallbackSuggestions("Birthday"));
    expect(second.source).toBe("fallback");
    expect(idsOf(second)).not.toContain(idsOf(first)[0]);
    expect(second.suggestions).toEqual(fallbackSuggestions("anything else"));
  });

  it.each([
    ["more than 100 ids", Array.from({ length: 101 }, (_, i) => `id${i}`)],
    ["an id with other characters", ["<script>"]],
    ["a list of numbers", [1, 2, 3]],
  ])("rejects seen with %s with 400, without calling the LLM", async (_, seen) => {
    const { app, calls } = setup();

    const response = await app.inject({
      method: "POST",
      url: "/v1/suggestions",
      headers: authHeaders,
      payload: { occasion: "Birthday", relationship: "Friend", seen },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: { code: "INVALID_INPUT" } });
    expect(calls).toHaveLength(0);
  });
});

/** A store that is down: every read or write fails. */
function brokenBank(fails: "list" | "add"): MessageBank {
  const bank = new InMemoryMessageBank();
  return {
    list: (key) => (fails === "list" ? Promise.reject(new Error("store down")) : bank.list(key)),
    add: (key, messages) =>
      fails === "add" ? Promise.reject(new Error("store down")) : bank.add(key, messages),
  };
}

describe("message bank failures", () => {
  it.each(["list", "add"] as const)(
    "serves LLM messages, not the fallback, when the bank's %s fails",
    async (fails) => {
      const fake = fakeLlm(batches());
      const app = buildTestApp({ llm: fake.llm, messageBank: brokenBank(fails) });

      const response = await app.inject({
        method: "POST",
        url: "/v1/suggestions",
        headers: authHeaders,
        payload: { occasion: "Birthday", relationship: "Friend" },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ source: "llm" });
      expect(textsOf(response.json())).toEqual(BATCHES[0]);
    },
  );
});
