import { describe, expect, it } from "vitest";
import { createJsonLogger } from "./json-logger.js";

describe("createJsonLogger", () => {
  it("writes one JSON line per entry with level and timestamp", () => {
    const lines: string[] = [];
    const logger = createJsonLogger({ write: (line) => lines.push(line), now: () => 0 });

    logger.info({ msg: "hello", requestId: "r1" });
    logger.warn({ msg: "careful" });
    logger.error({ msg: "bad", err: new Error("boom") });

    expect(lines).toHaveLength(3);
    const [info, warn, error] = lines.map((l) => JSON.parse(l) as Record<string, unknown>);
    expect(info).toEqual({
      level: "info",
      time: "1970-01-01T00:00:00.000Z",
      msg: "hello",
      requestId: "r1",
    });
    expect(warn?.level).toBe("warn");
    expect(error?.level).toBe("error");
    expect(error?.err).toMatchObject({ name: "Error", message: "boom" });
  });
});
