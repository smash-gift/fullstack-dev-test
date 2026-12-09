import type { Logger } from '../../../shared/logging/logger.port.js';
import type { TokenUsage } from './ports/message-generator.port.js';
import type { Outcome, Pricing } from './suggest-messages.types.js';

interface LogContext {
  requestId: string;
  uidHash: string;
  latencyMs: number;
  promptVersion: string;
  pricing?: Pricing;
}

export function logOutcome(
  logger: Logger,
  outcome: Outcome,
  { pricing, ...context }: LogContext,
): void {
  const { generated, failure } = outcome;
  logger[levelOf(outcome)]('suggestions', {
    ...context,
    source: outcome.source,
    attempts: outcome.attempts ?? 0,
    model: generated?.model,
    inputTokens: generated?.usage?.inputTokens,
    outputTokens: generated?.usage?.outputTokens,
    estimatedCostUsd: estimateCost(generated?.usage, pricing),
    failureKind: failure?.kind,
    failure: failure?.message,
  });
}

// A configuration failure needs a person; the others pass on their own.
function levelOf({ failure }: Outcome): keyof Logger {
  if (!failure) return 'info';
  return failure.kind === 'configuration' ? 'error' : 'warn';
}

function estimateCost(
  usage: TokenUsage | undefined,
  pricing: Pricing | undefined,
): number | undefined {
  if (!usage || !pricing) return undefined;
  return (
    (usage.inputTokens * pricing.inputPerMillion +
      usage.outputTokens * pricing.outputPerMillion) /
    1_000_000
  );
}
