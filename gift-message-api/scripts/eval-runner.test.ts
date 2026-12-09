import { expect, test } from 'vitest';
import type { MessageGenerator } from '../src/modules/suggestions/application/ports/message-generator.port.js';
import { FakeGenerator } from '../src/modules/suggestions/infra/fake/fake-generator.js';
import { formatReport, runEvals } from './eval-runner.js';
import type { EvalCase } from './eval-runner.types.js';

const cases: EvalCase[] = [
  {
    id: 'birthday-friend',
    occasion: 'birthday',
    relationship: 'female_friend',
    tone: 'heartfelt',
  },
  {
    id: 'wedding-boss',
    occasion: 'wedding',
    relationship: 'boss',
    tone: 'formal',
  },
];

const clock = { now: () => Date.now() };
const options = { runs: 2, attemptTimeoutMs: 1000, clock };

test('every run passes when the messages pass the guardrails', async () => {
  const report = await runEvals(new FakeGenerator('ok'), cases, options);

  expect(report).toMatchObject({
    promptVersion: 'fake.v1',
    model: 'fake',
    total: 4,
    passed: 4,
    passRate: 1,
    failures: {},
  });
});

test('counts the guardrail that rejects the messages', async () => {
  const report = await runEvals(
    new FakeGenerator('invalid_output'),
    cases,
    options,
  );

  expect(report).toMatchObject({
    passed: 0,
    passRate: 0,
    failures: { count: 4 },
  });
});

test('counts a provider failure by its kind', async () => {
  const report = await runEvals(
    new FakeGenerator('server_error'),
    cases,
    options,
  );

  expect(report).toMatchObject({ passed: 0, failures: { unavailable: 4 } });
});

test('a provider that never answers fails the run as a timeout', async () => {
  const report = await runEvals(new FakeGenerator('timeout'), cases, {
    ...options,
    runs: 1,
    attemptTimeoutMs: 5,
  });

  expect(report.failures).toEqual({ timeout: 2 });
});

test('an error that is not a provider failure stops the evals', async () => {
  const generator: MessageGenerator = {
    promptVersion: 'test.v1',
    generate: () => Promise.reject(new TypeError('bug')),
  };

  await expect(runEvals(generator, cases, options)).rejects.toThrow('bug');
});

test('reports the latency percentiles, the tokens and the cost', async () => {
  const generator: MessageGenerator = {
    promptVersion: 'test.v1',
    generate: () =>
      Promise.resolve({
        texts: ['Happy birthday to you, my friend!', 'Have a wonderful day!'],
        model: 'test-model',
        usage: { inputTokens: 1000, outputTokens: 500 },
      }),
  };
  // One run takes 100 ms, the other 300 ms.
  const ticks = [0, 100, 100, 400];
  const report = await runEvals(generator, cases.slice(0, 1), {
    runs: 2,
    attemptTimeoutMs: 1000,
    clock: { now: () => ticks.shift() ?? 0 },
    pricing: { inputPerMillion: 1, outputPerMillion: 2 },
  });

  expect(report).toMatchObject({
    latencyMs: { p50: 100, p95: 300 },
    tokens: { input: 2000, output: 1000 },
    estimatedCostUsd: 0.004,
  });
});

test('the printed report shows the pass rate and the failures', async () => {
  const report = await runEvals(
    new FakeGenerator('invalid_output'),
    cases,
    options,
  );

  const text = formatReport(report);

  expect(text).toContain('Pass rate: 0.0% (0/4)');
  expect(text).toContain('count: 4');
});
