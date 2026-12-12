import { describe, expect, it } from 'vitest';
import { GENERATION_FAILURE_REASONS } from '../../../application/ports/message-generator.js';
import { LogUseCaseEvents } from './log-use-case-events.js';
import type { MetricLogger } from './log-use-case-events.js';

const setup = () => {
  const lines: { event: string; fields: object }[] = [];
  const logger: MetricLogger = {
    info: (event, fields) => {
      lines.push({ event, fields });
    },
  };
  return { lines, events: new LogUseCaseEvents(logger) };
};

describe('LogUseCaseEvents', () => {
  it('logs fallback_total with the reason only', () => {
    const { lines, events } = setup();
    events.fallbackServed('timeout');
    expect(lines).toEqual([
      { event: 'metric', fields: { metric: 'fallback_total', reason: 'timeout' } },
    ]);
  });

  it('logs dependency_error_total with dependency, operation and error class name', () => {
    const { lines, events } = setup();
    events.dependencyFailed('history', 'save', 'HistoryWriteTimeoutError');
    expect(lines).toEqual([
      {
        event: 'metric',
        fields: {
          metric: 'dependency_error_total',
          dependency: 'history',
          operation: 'save',
          errorName: 'HistoryWriteTimeoutError',
        },
      },
    ]);
  });

  it('logs quota_exceeded_total with no other field', () => {
    const { lines, events } = setup();
    events.quotaExceeded();
    expect(lines).toEqual([{ event: 'metric', fields: { metric: 'quota_exceeded_total' } }]);
  });

  it('emits only closed-vocabulary values for every failure reason', () => {
    const { lines, events } = setup();
    for (const reason of GENERATION_FAILURE_REASONS) events.fallbackServed(reason);
    expect(lines).toHaveLength(GENERATION_FAILURE_REASONS.length);
    for (const line of lines) {
      expect(Object.keys(line.fields).sort()).toEqual(['metric', 'reason']);
    }
  });
});
