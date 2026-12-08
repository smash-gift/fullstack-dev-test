import { describe, expect, it } from "vitest";
import * as contracts from "./index.js";

describe("@gift/contracts", () => {
  it("loads the package entry point", () => {
    expect(contracts).toBeTypeOf("object");
  });
});
