import type { MessageGenerator } from '../src/modules/suggestions/application/ports/message-generator.port.js';
import type { Pricing } from '../src/modules/suggestions/application/suggest-messages.types.js';
import { GiftRequest } from '../src/modules/suggestions/domain/gift-request.js';
import { LlmError } from '../src/modules/suggestions/domain/llm.errors.js';
import { checkSuggestions } from '../src/modules/suggestions/domain/suggestion-guardrails.js';
import type {
  EvalCase,
  EvalOptions,
  EvalReport,
  RunResult,
} from './eval-runner.types.js';

// One run at a time, so the evals never trip the provider's rate limit.
export async function runEvals(
  generator: MessageGenerator,
  cases: readonly EvalCase[],
  options: EvalOptions,
): Promise<EvalReport> {
  const results: RunResult[] = [];
  let model: string | undefined;
  for (const evalCase of cases) {
    const request = GiftRequest.create({
      ...evalCase,
      exclude: evalCase.exclude ?? [],
    });
    for (let run = 0; run < options.runs; run++) {
      const { result, usedModel } = await runOnce(generator, request, options);
      results.push({ caseId: evalCase.id, ...result });
      model ??= usedModel;
    }
  }
  return summarize(generator.promptVersion, model, results, options);
}

async function runOnce(
  generator: MessageGenerator,
  request: GiftRequest,
  { attemptTimeoutMs, clock }: EvalOptions,
) {
  const startedAt = clock.now();
  try {
    const generated = await generator.generate(request, {
      signal: AbortSignal.timeout(attemptTimeoutMs),
    });
    const check = checkSuggestions(generated.texts, request);
    const result = {
      passed: check.ok,
      failure: check.ok ? undefined : check.reason,
      latencyMs: clock.now() - startedAt,
      texts: generated.texts,
      usage: generated.usage,
    };
    return { result, usedModel: generated.model };
  } catch (error) {
    // Anything but a provider failure is a bug in the script or the adapter.
    if (!(error instanceof LlmError)) throw error;
    const latencyMs = clock.now() - startedAt;
    return { result: { passed: false, failure: error.kind, latencyMs } };
  }
}

function summarize(
  promptVersion: string,
  model: string | undefined,
  results: RunResult[],
  { runs, pricing }: EvalOptions,
): EvalReport {
  const passed = results.filter((result) => result.passed).length;
  const latencies = results.map((result) => result.latencyMs);
  const tokens = {
    input: sum(results.map((result) => result.usage?.inputTokens ?? 0)),
    output: sum(results.map((result) => result.usage?.outputTokens ?? 0)),
  };
  return {
    promptVersion,
    model,
    runsPerCase: runs,
    total: results.length,
    passed,
    passRate: results.length === 0 ? 0 : passed / results.length,
    failures: countFailures(results),
    latencyMs: {
      p50: percentile(latencies, 50),
      p95: percentile(latencies, 95),
    },
    tokens,
    estimatedCostUsd: pricing && estimateCost(tokens, pricing),
    results,
  };
}

function countFailures(results: RunResult[]): Record<string, number> {
  const failures: Record<string, number> = {};
  for (const { failure } of results) {
    if (failure) failures[failure] = (failures[failure] ?? 0) + 1;
  }
  return failures;
}

// Nearest rank: always a latency that was measured.
function percentile(values: number[], rank: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.ceil((rank / 100) * sorted.length) - 1;
  return sorted[Math.max(index, 0)] ?? 0;
}

function estimateCost(
  tokens: EvalReport['tokens'],
  { inputPerMillion, outputPerMillion }: Pricing,
): number {
  return (
    (tokens.input * inputPerMillion + tokens.output * outputPerMillion) /
    1_000_000
  );
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

export function formatReport(report: EvalReport): string {
  const failures = Object.entries(report.failures)
    .map(([reason, count]) => `${reason}: ${count}`)
    .join(', ');
  const failedCases = [
    ...new Set(report.results.filter((r) => !r.passed).map((r) => r.caseId)),
  ];
  const cost =
    report.estimatedCostUsd === undefined
      ? 'not estimated (set OPENAI_INPUT_USD_PER_1M and OPENAI_OUTPUT_USD_PER_1M)'
      : `$${report.estimatedCostUsd.toFixed(4)}`;
  return [
    `Prompt ${report.promptVersion}, model ${report.model ?? 'unknown'}, runs per case: ${report.runsPerCase}`,
    `Pass rate: ${(report.passRate * 100).toFixed(1)}% (${report.passed}/${report.total})`,
    `Failures: ${failures || 'none'}`,
    `Failed cases: ${failedCases.join(', ') || 'none'}`,
    `Latency: p50 ${report.latencyMs.p50} ms, p95 ${report.latencyMs.p95} ms`,
    `Tokens: ${report.tokens.input} in, ${report.tokens.output} out`,
    `Estimated cost: ${cost}`,
  ].join('\n');
}
