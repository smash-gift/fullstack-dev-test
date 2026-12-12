import type { ReadinessState } from '../modules/health/application/readiness-state.js';

export interface ShutdownOptions {
  readonly app: { close(): Promise<unknown> };
  readonly readiness: ReadinessState;
  /**
   * Delay between "not ready" and closing the server. Must exceed the load balancer's health
   * interval (Traefik checks every ~2 s) so it sees the 503 and stops routing before we stop
   * accepting connections.
   */
  readonly drainMs: number;
  /** Budget for app.close() (in-flight requests + onClose hooks) after the drain. */
  readonly timeoutMs: number;
  readonly exit: (code: number) => void;
  readonly log: { info(message: string): void; error(message: string): void };
}

// Testable shutdown sequence; main.ts only wires process signals to it.
export function createShutdown(options: ShutdownOptions): (signal: string) => void {
  const { app, readiness, drainMs, timeoutMs, exit, log } = options;
  let started = false;
  let sawSigint = false;

  return (signal) => {
    // Idempotent: orchestrators and Ctrl+C often deliver the signal more than once.
    if (started) {
      // Dev convenience: a second Ctrl+C during the drain skips the wait. Repeated SIGTERMs (the
      // orchestrator re-sending) stay ignored so they can never cut a drain short.
      if (signal === 'SIGINT' && sawSigint) exit(130);
      sawSigint ||= signal === 'SIGINT';
      return;
    }
    started = true;
    sawSigint = signal === 'SIGINT';
    log.info(`received ${signal}, draining`);
    readiness.beginShutdown();

    // Hard stop covers drain + close, so a hung close can never keep the process alive forever.
    const forceTimer = setTimeout(() => {
      log.error('shutdown timed out, forcing exit');
      exit(1);
    }, drainMs + timeoutMs);

    setTimeout(() => {
      // Fastify's close() stops accepting connections, waits for in-flight requests, then runs
      // the onClose hooks (Redis, Firebase).
      app.close().then(
        () => {
          clearTimeout(forceTimer);
          exit(0);
        },
        (error: unknown) => {
          clearTimeout(forceTimer);
          // Name only: messages can carry connection strings.
          log.error(`error while closing: ${error instanceof Error ? error.name : 'unknown'}`);
          exit(1);
        },
      );
    }, drainMs);
  };
}
