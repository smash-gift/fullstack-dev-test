import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createFileHistoryStore, createMemoryHistoryStore } from "./history.js";

test("keeps shared history after the store is recreated", async () => {
  const directory = await mkdtemp(join(tmpdir(), "mensageria-history-"));
  try {
    const file = join(directory, "history.json");
    await createFileHistoryStore(file).add("Aniversário", "Amigo(a)", {
      suggestions: ["Primeira mensagem", "Segunda mensagem"],
      source: "llm",
    });
    const entries = await createFileHistoryStore(file).list();
    assert.equal(entries.length, 2);
    assert.equal(entries[0].occasion, "Aniversário");
    assert.equal(entries[0].message, "Primeira mensagem");
    assert.equal(entries[1].message, "Segunda mensagem");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("memory history stores and lists individual messages", async () => {
  const store = createMemoryHistoryStore();
  await store.add("Natal", "Colega", {
    suggestions: ["Boas festas!", "Muita alegria neste Natal."],
    source: "fallback",
  });

  const entries = await store.list();
  assert.equal(entries.length, 2);
  assert.deepEqual(entries.map((entry) => entry.message), ["Boas festas!", "Muita alegria neste Natal."]);
  assert.ok(entries.every((entry) => entry.occasion === "Natal" && entry.relationship === "Colega"));
});

test("file history falls back to empty list when file is corrupted", async () => {
  const directory = await mkdtemp(join(tmpdir(), "mensageria-history-"));
  try {
    const file = join(directory, "history.json");
    await writeFile(file, "{broken", "utf8");
    const entries = await createFileHistoryStore(file).list();
    assert.deepEqual(entries, []);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
