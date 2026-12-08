import type { LlmProvider } from "../../src/application/ports/llm-provider.js";
import type { LlmFailure } from "../../src/domain/llm-failure.js";
import type { Result } from "../../src/domain/result.js";

type GenerateInput = Parameters<LlmProvider["generate"]>[0];
type LlmResult = Result<string[], LlmFailure>;

/** One scripted call: a fixed result, or a function for delays, hangs and thrown bugs. */
export type ScriptedCall =
  LlmResult | ((input: GenerateInput, signal: AbortSignal) => Promise<LlmResult>);

export const succeed = (messages: string[]): LlmResult => ({ ok: true, value: messages });
export const fail = (error: LlmFailure): LlmResult => ({ ok: false, error });

/** Never answers until the signal aborts, then reports a timeout like a real adapter. */
export const hang: ScriptedCall = (_input, signal) =>
  new Promise((resolve) => {
    const onAbort = () => resolve(fail({ kind: "timeout" }));
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  });

export class FakeLlmProvider implements LlmProvider {
  readonly calls: { input: GenerateInput; signal: AbortSignal }[] = [];
  private readonly script: ScriptedCall[];

  /** The nth call consumes the nth entry. An unscripted call throws. */
  constructor(...script: ScriptedCall[]) {
    this.script = script;
  }

  async generate(input: GenerateInput, { signal }: { signal: AbortSignal }): Promise<LlmResult> {
    this.calls.push({ input, signal });
    const next = this.script[this.calls.length - 1];
    if (!next) throw new Error(`FakeLlmProvider: unscripted call #${this.calls.length}`);
    return typeof next === "function" ? next(input, signal) : next;
  }
}
