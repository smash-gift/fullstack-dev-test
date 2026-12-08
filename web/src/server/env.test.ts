import { describe, expect, it, vi } from "vitest";

// "server-only" throws outside a React Server environment; tests run the module directly.
vi.mock("server-only", () => ({}));

const { getServerEnv } = await import("./env");

describe("getServerEnv", () => {
  it("defaults API_BASE_URL to the compose backend service", () => {
    expect(getServerEnv({}).API_BASE_URL).toBe("http://backend:4000");
  });

  it("reads API_BASE_URL at runtime", () => {
    expect(getServerEnv({ API_BASE_URL: "http://localhost:4000" }).API_BASE_URL).toBe(
      "http://localhost:4000",
    );
  });

  it("rejects an invalid URL", () => {
    expect(() => getServerEnv({ API_BASE_URL: "not a url" })).toThrow(/API_BASE_URL/);
  });

  it("rejects a URL without an http(s) scheme", () => {
    expect(() => getServerEnv({ API_BASE_URL: "backend:4000" })).toThrow(/API_BASE_URL/);
  });
});
