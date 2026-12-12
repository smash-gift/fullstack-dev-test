import type { GenerationFailureReason } from '../../../application/ports/message-generator.js';
import type {
  DependencyName,
  DependencyOperation,
  UseCaseEvents,
} from '../../../application/ports/use-case-events.js';

// Same shape as the app's other loggers (`warn(event, fields)`); the composition root adapts pino.
export interface MetricLogger {
  info(event: string, fields: Readonly<Record<string, string>>): void;
}

// Metrics as structured log lines (a log-based metric pipeline counts them by the `metric` field).
// Privacy: only closed vocabularies and the error class name are emitted, never an error message
// or any request data, because messages can echo user text.
export class LogUseCaseEvents implements UseCaseEvents {
  constructor(private readonly logger: MetricLogger) {}

  dependencyFailed<D extends DependencyName>(
    dependency: D,
    operation: DependencyOperation<D>,
    errorName: string,
  ): void {
    this.logger.info('metric', {
      metric: 'dependency_error_total',
      dependency,
      operation,
      errorName,
    });
  }

  fallbackServed(reason: GenerationFailureReason): void {
    this.logger.info('metric', { metric: 'fallback_total', reason });
  }

  quotaExceeded(): void {
    this.logger.info('metric', { metric: 'quota_exceeded_total' });
  }
}
