import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { createApp } from "./app.js";

const server = createApp(async () => {
  throw new Error("Provider timed out: secret detail");
});
let url: string;

before(async () => {
  server.listen(0);
  await once(server, "listening");
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/suggestions`;
});

after(async () => {
  server.close();
  await once(server, "close");
});

test("returns a safe fallback when the LLM fails", async () => {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ occasion: "Aniversário", relationship: "Amigo" }),
  });
  const body = (await response.json()) as { source: string; suggestions: string[] };

  assert.equal(response.status, 200);
  assert.equal(body.source, "fallback");
  assert.equal(body.suggestions.length, 3);
  assert.ok(body.suggestions.every((message) => message.length > 0));
  assert.ok(!JSON.stringify(body).includes("secret detail"));
});

test("rejects invalid input before calling the LLM", async () => {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ occasion: "", relationship: "Amigo" }),
  });
  assert.equal(response.status, 400);
});

test("shares generated messages through the history endpoint", async () => {
  const created = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ occasion: "Formatura", relationship: "Colega" }),
  });
  assert.equal(created.status, 200);
  const response = await fetch(url.replace("/api/suggestions", "/api/history"));
  const body = (await response.json()) as { history: Array<{ occasion: string; message: string }> };

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.ok(body.history.some((item) => item.occasion === "Formatura" && item.message.length > 0));
});
