import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createFileHistoryStore } from "./history.js";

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
