import type { SuggestionRequest } from "../suggestions/schemas.js";
import { LlmError, type LlmErrorKind, type LlmProvider } from "./provider.js";

export type FakeBehavior =
  | { type: "succeed"; suggestions?: string[] }
  | { type: "fail"; kind: LlmErrorKind }
  | { type: "hang" };

export type FakeScript = (input: SuggestionRequest, callIndex: number) => FakeBehavior;

export const FAKE_FAILURE_TRIGGER = "simulate failure";

const defaultScript: FakeScript = (input) =>
  input.occasion.toLowerCase().includes(FAKE_FAILURE_TRIGGER)
    ? { type: "fail", kind: "server_error" }
    : { type: "succeed" };

export class FakeProvider implements LlmProvider {
  readonly name = "fake";
  calls = 0;

  constructor(private readonly script: FakeScript = defaultScript) {}

  async generateSuggestions(input: SuggestionRequest, signal: AbortSignal): Promise<string[]> {
    const behavior = this.script(input, this.calls++);

    switch (behavior.type) {
      case "succeed":
        return behavior.suggestions ?? fakeSuggestions(input);
      case "fail":
        throw new LlmError(behavior.kind, `Fake ${behavior.kind}`);
      case "hang":
        return new Promise((_, reject) => {
          signal.addEventListener("abort", () => reject(new LlmError("timeout", "Fake timeout")), { once: true });
        });
    }
  }
}

function fakeSuggestions({ occasion, relationship }: SuggestionRequest): string[] {
  const o = occasion.toLowerCase();
  const r = relationship.toLowerCase();
  return [
    `Happy ${o}! Grateful to have you as my ${r}.`,
    `Wishing you a wonderful ${o}, dear ${r}.`,
    `Cheers to you on your ${o}!`,
  ];
}
