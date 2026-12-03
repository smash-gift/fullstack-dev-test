import { describe, expect, it } from "vitest";
import { MemoryStore } from "../src/cache/store.js";

describe("MemoryStore", () => {
  it("expires entries after their TTL", async () => {
    let now = 0;
    const store = new MemoryStore(10, () => now);

    await store.set("a", "1", 1);
    now = 999;
    expect(await store.get("a")).toBe("1");
    now = 1_000;
    expect(await store.get("a")).toBeNull();
  });

  it("never grows beyond maxEntries, dropping expired entries first and then the oldest", async () => {
    let now = 0;
    const store = new MemoryStore(3, () => now);

    await store.set("short", "x", 1);
    await store.set("old", "x", 60);
    await store.set("mid", "x", 60);
    now = 2_000;
    await store.set("new", "x", 60);
    await store.set("newest", "x", 60);

    expect(store.size).toBe(3);
    expect(await store.get("short")).toBeNull();
    expect(await store.get("old")).toBeNull();
    expect(await store.get("newest")).toBe("x");
  });
});
