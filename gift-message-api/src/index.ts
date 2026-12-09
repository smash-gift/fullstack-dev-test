import { onRequest } from 'firebase-functions/https';
import { suggestionsHandler } from './composition-root.js';
import { openAiApiKey } from './config/params.js';

export const suggestions = onRequest(
  {
    secrets: [openAiApiKey],
    // Above LLM_TOTAL_BUDGET_MS (12 s), so the fallback still has time.
    timeoutSeconds: 30,
    // Only the Next.js server calls it, never a browser.
    cors: false,
  },
  suggestionsHandler,
);
