// @vitest-environment node
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { afterAll, describe, expect, it } from "vitest";
import { keepConnectionsAlive } from "./keep-alive.js";

const server = createServer((_req, res) => res.end("ok"));
// Longer than the idle gap below, so only the client decides when the socket closes.
server.keepAliveTimeout = 30_000;

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

describe("keepConnectionsAlive", () => {
  it("reuses a connection of the built-in fetch after more than undici's 4 s default", async () => {
    let connections = 0;
    server.on("connection", () => connections++);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const url = `http://localhost:${(server.address() as AddressInfo).port}`;
    keepConnectionsAlive();

    await (await fetch(url)).text();
    await sleep(5500);
    await (await fetch(url)).text();

    expect(connections).toBe(1);
  }, 15_000);
});
