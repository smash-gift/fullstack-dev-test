import { afterEach, describe, expect, it } from "vitest";
import {
  IP_LIMIT,
  IP_WINDOW_MS,
  RateLimitError,
  assertWithinIpLimit,
  clearIpLimit,
  clientIp,
} from "./rate-limit";

afterEach(() => {
  clearIpLimit();
});

describe("ip rate limit", () => {
  it("allows the limit and rejects the next call from the same ip", () => {
    const start = 1_700_000_000_000;
    for (let call = 0; call < IP_LIMIT; call += 1) {
      assertWithinIpLimit("203.0.113.8", start);
    }
    expect(() => assertWithinIpLimit("203.0.113.8", start)).toThrow(RateLimitError);
    assertWithinIpLimit("203.0.113.9", start);
  });

  it("allows the same ip again after the window", () => {
    const start = 1_700_000_000_000;
    for (let call = 0; call < IP_LIMIT; call += 1) {
      assertWithinIpLimit("203.0.113.8", start);
    }
    expect(() => assertWithinIpLimit("203.0.113.8", start + IP_WINDOW_MS - 1)).toThrow(RateLimitError);
    assertWithinIpLimit("203.0.113.8", start + IP_WINDOW_MS);
  });

  it("reads the socket address before a forwarded header", () => {
    expect(clientIp({ ip: " 198.51.100.4 ", header: () => "203.0.113.1" })).toBe("198.51.100.4");
    expect(clientIp({ ip: " ", header: () => "203.0.113.1, 10.0.0.1" })).toBe("203.0.113.1");
    expect(clientIp({ header: () => ["203.0.113.7, 10.0.0.2"] })).toBe("203.0.113.7");
    expect(clientIp({})).toBe("unknown");
  });
});
