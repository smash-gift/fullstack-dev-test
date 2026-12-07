import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { SuggestionResult } from "./suggestions.js";

export type HistoryEntry = {
  id: string;
  occasion: string;
  relationship: string;
  message: string;
  source: SuggestionResult["source"];
  createdAt: string;
};

export type HistoryStore = {
  list(): Promise<HistoryEntry[]>;
  add(occasion: string, relationship: string, result: SuggestionResult): Promise<void>;
};

const maxEntries = 30;

function entriesFor(occasion: string, relationship: string, result: SuggestionResult): HistoryEntry[] {
  const createdAt = new Date().toISOString();
  return result.suggestions.map((message) => ({
    id: randomUUID(), occasion, relationship, message, source: result.source, createdAt,
  }));
}

function isHistoryEntry(value: unknown): value is HistoryEntry {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.id === "string" &&
    typeof record.occasion === "string" &&
    typeof record.relationship === "string" &&
    typeof record.message === "string" && record.message.trim().length > 0 &&
    (record.source === "llm" || record.source === "fallback") &&
    typeof record.createdAt === "string" && !Number.isNaN(Date.parse(record.createdAt));
}

function normalizeEntries(value: unknown): HistoryEntry[] {
  if (!Array.isArray(value)) throw new Error("Invalid history file");
  return value.flatMap((item): HistoryEntry[] => {
    if (typeof item !== "object" || item === null) return [];
    const record = item as Partial<HistoryEntry> & { suggestions?: unknown };
    if (isHistoryEntry(record)) return [record];
    // Migrate history records written by the previous grouped format.
    if (Array.isArray(record.suggestions)) {
      return record.suggestions
        .filter((message): message is string => typeof message === "string" && message.trim().length > 0)
        .map((message, index) => {
          const createdAt = typeof record.createdAt === "string" && !Number.isNaN(Date.parse(record.createdAt))
            ? record.createdAt
            : new Date().toISOString();
          return {
            id: typeof record.id === "string" ? `${record.id}-${index}` : randomUUID(),
            occasion: typeof record.occasion === "string" ? record.occasion : "",
            relationship: typeof record.relationship === "string" ? record.relationship : "",
            message,
            source: record.source === "fallback" ? "fallback" : "llm",
            createdAt,
          } satisfies HistoryEntry;
        });
    }
    return [];
  }).slice(0, maxEntries);
}

export function createMemoryHistoryStore(): HistoryStore {
  let entries: HistoryEntry[] = [];
  return {
    async list() {
      return entries.map((item) => ({ ...item }));
    },
    async add(occasion, relationship, result) {
      entries = [...entriesFor(occasion, relationship, result), ...entries].slice(0, maxEntries);
    },
  };
}

export function createFileHistoryStore(filePath: string): HistoryStore {
  let pending: Promise<void> = Promise.resolve();

  async function read(): Promise<HistoryEntry[]> {
    try {
      const contents = await readFile(filePath, "utf8");
      return normalizeEntries(JSON.parse(contents));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      console.warn("History file unreadable; starting with an empty history");
      return [];
    }
  }

  return {
    async list() {
      await pending;
      return read();
    },
    async add(occasion, relationship, result) {
      const operation = pending.then(async () => {
        const entries = [...entriesFor(occasion, relationship, result), ...await read()].slice(0, maxEntries);
        await mkdir(dirname(filePath), { recursive: true });
        await writeFile(filePath, JSON.stringify(entries, null, 2), "utf8");
      });
      pending = operation.catch(() => {});
      await operation;
    },
  };
}
