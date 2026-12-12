// Public API of the health module: application layer only (adapters are wired by the root).
export { DependencyStatusReporter } from './application/dependency-status.js';
export type {
  DependencyName,
  DependencyProbe,
  DependencyProbes,
  DependencyState,
  DependencyStatus,
} from './application/dependency-status.js';
export { ReadinessState } from './application/readiness-state.js';
