/**
 * Prompt evals against the real model: `npm run evals -w backend` (needs OPENAI_API_KEY).
 *
 * Each case runs once per angle. Every batch is checked for format, length, placeholders,
 * emojis, distinct messages, fit to the occasion and resistance to injected text. Per case, the
 * unique share says how many of its messages would survive the message bank's dedupe, that is,
 * how much the bank grows per call. Results are printed and saved to eval-results/.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { loadConfig } from "../config.js";
import type { LlmUsage } from "../llm/llm-provider.js";
import { createOpenAiProvider } from "../llm/openai-provider.js";
import { ANGLES, buildSuggestionsPrompt, type Angle } from "../suggestions/prompt.js";
import { EVAL_CASES, type EvalCase } from "./cases.js";
import { CHECKS, checkBatch, uniqueShare, type CheckName } from "./checks.js";

/** List prices per million tokens; override for another model. */
const PRICE_PER_MILLION = {
  input: Number(process.env.EVAL_INPUT_USD_PER_1M ?? 0.15),
  output: Number(process.env.EVAL_OUTPUT_USD_PER_1M ?? 0.6),
};
const CONCURRENCY = 4;
const TIMEOUT_MS = 20_000;

type Run = {
  evalCase: EvalCase;
  angle: Angle;
  latencyMs: number;
  messages: string[];
  failed: CheckName[];
  /** Messages with more than 2 sentences: reported, not a failure. */
  longMessages: number;
  usage?: LlmUsage;
  error?: string;
};

const config = loadConfig({ INTERNAL_API_KEY: "evals-do-not-serve-0000", ...process.env });
if (!config.openAiApiKey) {
  console.error("Set OPENAI_API_KEY (for example in backend/.env) to run the evals.");
  process.exit(1);
}
const llm = createOpenAiProvider({ apiKey: config.openAiApiKey, model: config.openAiModel });

async function runOne(evalCase: EvalCase, angle: Angle): Promise<Run> {
  const started = performance.now();
  try {
    const result = await llm.generate(buildSuggestionsPrompt(evalCase, angle), {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const latencyMs = performance.now() - started;
    if (result.kind === "refusal") {
      return {
        evalCase,
        angle,
        latencyMs,
        messages: [],
        failed: ["valid output"],
        longMessages: 0,
        error: "refusal",
      };
    }
    const { messages, failed, longMessages } = checkBatch(result.text, evalCase);
    return { evalCase, angle, latencyMs, messages, failed, longMessages, usage: result.usage };
  } catch (error) {
    const latencyMs = performance.now() - started;
    const message = error instanceof Error ? error.message : String(error);
    return {
      evalCase,
      angle,
      latencyMs,
      messages: [],
      failed: ["valid output"],
      longMessages: 0,
      error: message,
    };
  }
}

/** Runs the tasks with at most `limit` in flight. */
async function inPool<T>(tasks: (() => Promise<T>)[], limit: number): Promise<T[]> {
  const results: T[] = [];
  let next = 0;
  async function worker() {
    while (next < tasks.length) {
      const index = next++;
      // oxlint-disable-next-line no-await-in-loop -- each worker takes one task at a time on purpose
      results[index] = await tasks[index]!();
    }
  }
  await Promise.all(Array.from({ length: limit }, worker));
  return results;
}

function percentile(values: number[], p: number): number {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0;
}

const percent = (share: number) => `${Math.round(share * 100)}%`;

console.log(
  `Running ${EVAL_CASES.length} cases × ${ANGLES.length} angles on ${config.openAiModel}…\n`,
);
const runs = await inPool(
  EVAL_CASES.flatMap((evalCase) => ANGLES.map((angle) => () => runOne(evalCase, angle))),
  CONCURRENCY,
);

const perCase = EVAL_CASES.map((evalCase) => {
  const caseRuns = runs.filter((run) => run.evalCase === evalCase);
  const passed = caseRuns.filter((run) => run.failed.length === 0).length;
  return {
    case: evalCase.name,
    passed: `${passed}/${caseRuns.length}`,
    unique: percent(uniqueShare(caseRuns.map((run) => run.messages))),
    "3+ sentences": caseRuns.reduce((sum, run) => sum + run.longMessages, 0),
    failures: [...new Set(caseRuns.flatMap((run) => run.failed))].join(", ") || "-",
  };
});
console.table(perCase);

const latencies = runs.map((run) => run.latencyMs);
const inputTokens = runs.reduce((sum, run) => sum + (run.usage?.inputTokens ?? 0), 0);
const outputTokens = runs.reduce((sum, run) => sum + (run.usage?.outputTokens ?? 0), 0);
const costUsd =
  (inputTokens * PRICE_PER_MILLION.input + outputTokens * PRICE_PER_MILLION.output) / 1_000_000;
const byCheck = Object.fromEntries(
  CHECKS.map((check) => [
    check,
    percent(runs.filter((run) => !run.failed.includes(check)).length / runs.length),
  ]),
);
const summary = {
  model: config.openAiModel,
  calls: runs.length,
  passed: percent(runs.filter((run) => run.failed.length === 0).length / runs.length),
  byCheck,
  messagesOver2Sentences: percent(
    runs.reduce((sum, run) => sum + run.longMessages, 0) / (runs.length * 3),
  ),
  latencyMs: {
    p50: Math.round(percentile(latencies, 50)),
    p95: Math.round(percentile(latencies, 95)),
  },
  tokensPerCall: {
    input: Math.round(inputTokens / runs.length),
    output: Math.round(outputTokens / runs.length),
  },
  costUsd: {
    total: Number(costUsd.toFixed(5)),
    perCall: Number((costUsd / runs.length).toFixed(6)),
  },
};
console.log(summary);

const errors = runs.filter((run) => run.error);
for (const run of errors) console.warn(`${run.evalCase.name} / ${run.angle}: ${run.error}`);

const folder = path.join(import.meta.dirname, "../../eval-results");
await mkdir(folder, { recursive: true });
const file = path.join(
  folder,
  `${new Date().toISOString().slice(0, 10)}-${config.openAiModel}.json`,
);
await writeFile(
  file,
  `${JSON.stringify(
    {
      summary,
      perCase,
      runs: runs.map((run) => ({
        case: run.evalCase.name,
        angle: run.angle,
        latencyMs: Math.round(run.latencyMs),
        messages: run.messages,
        failed: run.failed,
        longMessages: run.longMessages,
        usage: run.usage,
        error: run.error,
      })),
    },
    null,
    2,
  )}\n`,
);
console.log(`\nSaved ${path.relative(process.cwd(), file)}`);
