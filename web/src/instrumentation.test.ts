import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// "server-only" throws outside a React Server environment; tests run the module directly.
vi.mock("server-only", () => ({}));

const { register } = await import("./instrumentation");

let exit: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("register", () => {
  it("exits at startup when API_BASE_URL is invalid, naming only the variable", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("API_BASE_URL", "backend:4000");
    await register();
    expect(exit).toHaveBeenCalledWith(1);
    const logged = String(vi.mocked(console.error).mock.calls[0]?.[0]);
    expect(logged).toMatch(/API_BASE_URL/);
    expect(logged).not.toMatch(/backend:4000/);
  });

  it("starts with a valid API_BASE_URL", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("API_BASE_URL", "http://localhost:4000");
    await register();
    expect(exit).not.toHaveBeenCalled();
  });

  it("does nothing outside the Node.js runtime", async () => {
    vi.stubEnv("NEXT_RUNTIME", "edge");
    vi.stubEnv("API_BASE_URL", "not a url");
    await register();
    expect(exit).not.toHaveBeenCalled();
  });
});
