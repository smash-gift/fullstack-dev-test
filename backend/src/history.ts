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

function normalizeEntries(value: unknown): HistoryEntry[] {
  if (!Array.isArray(value)) throw new Error("Invalid history file");
  return value.flatMap((item): HistoryEntry[] => {
    if (typeof item !== "object" || item === null) return [];
    const record = item as Partial<HistoryEntry> & { suggestions?: unknown };
    if (typeof record.message === "string") return [record as HistoryEntry];
    // Migrate history records written by the previous grouped format.
    if (Array.isArray(record.suggestions)) {
      return record.suggestions.filter((message): message is string => typeof message === "string").map((message, index) => ({
        id: `${record.id || randomUUID()}-${index}`,
        occasion: record.occasion || "",
        relationship: record.relationship || "",
        message,
        source: record.source === "fallback" ? "fallback" : "llm",
        createdAt: record.createdAt || new Date().toISOString(),
      }));
    }
    return [];
  }).slice(0, maxEntries);
}

export function createMemoryHistoryStore(): HistoryStore {
  let entries: HistoryEntry[] = [];
  return {
    async list() { return entries.map((item) => ({ ...item, suggestions: [...item.suggestions] })); },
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
      throw error;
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
