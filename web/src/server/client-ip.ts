import "server-only";
import { isIP } from "node:net";

/**
 * The address to rate limit on: only the right-most X-Forwarded-For entry.
 *
 * Next sets the header to the socket address when the request has none, and a proxy in front
 * of Next appends the address it saw, so the last entry is the only one that was not
 * necessarily written by the client. Earlier entries are dropped because the backend trusts
 * private addresses as proxies and would walk past them to a forged one.
 *
 * Without a proxy in front of Next, a client that sends its own header still chooses the value:
 * Route Handlers have no access to the socket.
 *
 * A malformed last entry yields `undefined`, and the backend then counts the request against
 * this container's address. Only clients that sent a malformed header share that bucket:
 * Next fills a missing header from the socket, so well-behaved clients always have an address.
 */
export function clientIp(headers: Headers): string | undefined {
  const closest = headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return closest && isIP(closest) ? closest : undefined;
}
