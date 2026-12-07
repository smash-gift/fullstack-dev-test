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

test("requires token for history when configured", async () => {
  const store = createMemoryHistoryStore();
  await store.add("Natal", "Amigo", { suggestions: ["Oi", "Tudo bem"], source: "llm" });
  const server = await withServer(createApp(async () => ["Oi!", "Tudo bem?"], "http://localhost:3000", store, { historyToken: "secret" }));
  try {
    const unauthorized = await fetch(`${server.url}/api/history`);
    assert.equal(unauthorized.status, 401);

    const authorized = await fetch(`${server.url}/api/history`, { headers: { Authorization: "Bearer secret" } });
    assert.equal(authorized.status, 200);
  } finally {
    await server.close();
  }
});

test("rate limits excessive requests", async () => {
  const server = await withServer(createApp(async () => ["Oi!", "Tudo bem?"], "http://localhost:3000", createMemoryHistoryStore(), { rateLimitMaxRequests: 2, rateLimitWindowMs: 60_000 }));
  try {
    const body = JSON.stringify({ occasion: "Aniversário", relationship: "Amigo" });
    const headers = { "Content-Type": "application/json" };
    const first = await fetch(`${server.url}/api/suggestions`, { method: "POST", headers, body });
    const second = await fetch(`${server.url}/api/suggestions`, { method: "POST", headers, body });
    const third = await fetch(`${server.url}/api/suggestions`, { method: "POST", headers, body });
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(third.status, 429);
  } finally {
    await server.close();
  }
});
