import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { createApp } from "./app.js";
import { createMemoryHistoryStore } from "./history.js";

async function withServer(app: ReturnType<typeof createApp>) {
  app.listen(0);
  await once(app, "listening");
  const port = (app.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    async close() {
      app.close();
      await once(app, "close");
    },
  };
}

test("returns suggestions when history persistence fails", async () => {
  const store = createMemoryHistoryStore();
  store.add = async () => {
    throw new Error("disk full");
  };
  const server = await withServer(createApp(async () => ["Oi!", "Tudo bem?"], "http://localhost:3000", store));
  try {
    const response = await fetch(`${server.url}/api/suggestions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ occasion: "Aniversário", relationship: "Amigo" }),
    });
    const body = (await response.json()) as { source: string; suggestions: string[] };
    assert.equal(response.status, 200);
    assert.equal(body.source, "llm");
    assert.deepEqual(body.suggestions, ["Oi!", "Tudo bem?"]);
  } finally {
    await server.close();
  }
});

test("rejects unsupported method and content type", async () => {
  const server = await withServer(createApp(async () => ["Oi!", "Tudo bem?"]));
  try {
    const methodResponse = await fetch(`${server.url}/api/suggestions`, { method: "GET" });
    assert.equal(methodResponse.status, 405);

    const typeResponse = await fetch(`${server.url}/api/suggestions`, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "hello",
    });
    assert.equal(typeResponse.status, 415);
  } finally {
    await server.close();
  }
});

test("returns 500 when history listing fails", async () => {
  const store = createMemoryHistoryStore();
  store.list = async () => {
    throw new Error("boom");
  };
  const server = await withServer(createApp(async () => ["Oi!", "Tudo bem?"], "http://localhost:3000", store));
  try {
    const response = await fetch(`${server.url}/api/history`);
    assert.equal(response.status, 500);
  } finally {
    await server.close();
  }
});
