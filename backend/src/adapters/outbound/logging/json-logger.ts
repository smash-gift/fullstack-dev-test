import type { Logger } from "../../../application/ports/logger.js";

type Level = "info" | "warn" | "error";

interface JsonLoggerOptions {
  write?: (line: string) => void;
  now?: () => number;
}

function serializeErrors(_key: string, value: unknown): unknown {
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack };
  }
  return value;
}

/** Writes one JSON object per line to stdout. Callers must never pass secrets in entries. */
export function createJsonLogger(options: JsonLoggerOptions = {}): Logger {
  const write = options.write ?? ((line: string) => process.stdout.write(`${line}\n`));
  const now = options.now ?? Date.now;

  const log = (level: Level, entry: object) => {
    const time = new Date(now()).toISOString();
    write(JSON.stringify({ level, time, ...entry }, serializeErrors));
  };

  return {
    info: (entry) => log("info", entry),
    warn: (entry) => log("warn", entry),
    error: (entry) => log("error", entry),
  };
}
