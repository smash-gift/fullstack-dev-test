import { Agent, setGlobalDispatcher } from "undici";

const KEEP_ALIVE_MS = 60_000;

/**
 * Keeps idle connections to Gemini open between requests, because opening a new one is slow.
 * `@google/genai` has no option for this: it sends through Node's global dispatcher, so this is
 * process-wide and belongs to the composition root.
 */
export function keepConnectionsAlive(): void {
  setGlobalDispatcher(new Agent({ keepAliveTimeout: KEEP_ALIVE_MS }));
}
