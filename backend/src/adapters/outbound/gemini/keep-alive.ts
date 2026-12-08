import { Agent, setGlobalDispatcher } from "undici";

/**
 * How long an idle connection stays open. Kept under typical server-side idle timeouts, so the
 * client closes a socket before the server does and a POST is not sent on a socket that is
 * already closed.
 */
export const KEEP_ALIVE_MS = 30_000;

/**
 * Keeps idle connections to Gemini open between requests, because opening a new one costs
 * ~2.5 s. `@google/genai` sends through Node's built-in fetch, whose dispatcher can only be
 * replaced with `undici` (the one dependency added after phase 1, for this reason). It is set
 * process-wide in the composition root; Gemini is the only outbound HTTP the backend makes.
 */
export function keepConnectionsAlive(): void {
  setGlobalDispatcher(new Agent({ keepAliveTimeout: KEEP_ALIVE_MS }));
}
