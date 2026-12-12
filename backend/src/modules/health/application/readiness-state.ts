// Process-level readiness: one instance per process, shared by the readiness route and the
// shutdown sequence. It only knows "am I draining?"; dependency health never feeds into it.
export class ReadinessState {
  private shuttingDown = false;

  get isShuttingDown(): boolean {
    return this.shuttingDown;
  }

  beginShutdown(): void {
    this.shuttingDown = true;
  }
}
