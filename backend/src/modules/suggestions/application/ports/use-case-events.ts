import type { GenerationFailureReason } from './message-generator.js';

// Each dependency owns its own closed set of operations, so a report such as
// ('history', 'consume') is a compile error instead of a misleading metric label.
export interface DependencyOperations {
  readonly cache: 'get' | 'set';
  readonly quota: 'consume' | 'release';
  readonly history: 'save';
  readonly fallback: 'get';
  readonly lock: 'acquire' | 'release';
}
export type DependencyName = keyof DependencyOperations;
export type DependencyOperation<D extends DependencyName = DependencyName> =
  DependencyOperations[D];

// Observability seam owned by the application layer; logger/metrics adapters implement it later
// (`fallback_total{reason}`, dependency error counters). Arguments are deliberately free of user
// text: only closed vocabularies and the error class name, never the message (it may echo input).
export interface UseCaseEvents {
  dependencyFailed<D extends DependencyName>(
    dependency: D,
    operation: DependencyOperation<D>,
    errorName: string,
  ): void;
  fallbackServed(reason: GenerationFailureReason): void;
  quotaExceeded(): void;
}
