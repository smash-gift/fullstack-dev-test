import type { Logger } from "../../src/application/ports/logger.js";

export interface LogRecord {
  level: "info" | "warn" | "error";
  entry: object;
}

/** Prints nothing; keeps the records so tests can assert on them. */
export function silentLogger(): Logger & { records: LogRecord[] } {
  const records: LogRecord[] = [];
  return {
    records,
    info: (entry) => void records.push({ level: "info", entry }),
    warn: (entry) => void records.push({ level: "warn", entry }),
    error: (entry) => void records.push({ level: "error", entry }),
  };
}
