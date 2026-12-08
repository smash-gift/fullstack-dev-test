/** Structured logger port. Entries are plain objects; adapters decide the output format. */
export interface Logger {
  info(entry: object): void;
  warn(entry: object): void;
  error(entry: object): void;
}
