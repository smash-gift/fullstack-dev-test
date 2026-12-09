import type { TokenUsage } from '../src/modules/suggestions/application/ports/message-generator.port.js';
import type { Pricing } from '../src/modules/suggestions/application/suggest-messages.types.js';
import type { Clock } from '../src/shared/time/time.port.js';

export interface EvalCase {
  id: string;
  occasion: string;
  relationship: string;
  tone: string;
  exclude?: string[];
}

export interface EvalOptions {
  runs: number;
  attemptTimeoutMs: number;
  clock: Clock;
  pricing?: Pricing;
}

export interface RunResult {
  caseId: string;
  passed: boolean;
  failure?: string;
  latencyMs: number;
  texts?: string[];
  usage?: TokenUsage;
}

export interface EvalReport {
  promptVersion: string;
  model?: string;
  runsPerCase: number;
  total: number;
  passed: number;
  passRate: number;
  failures: Record<string, number>;
  latencyMs: { p50: number; p95: number };
  tokens: { input: number; output: number };
  estimatedCostUsd?: number;
  results: RunResult[];
}
