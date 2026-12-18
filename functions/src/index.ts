import { onCall, HttpsError } from "firebase-functions/v2/https";
import { loadLocalSecrets } from "./env";
import { callGemini } from "./gemini";
import { RateLimitError, assertWithinIpLimit, clientIp } from "./rate-limit";
import { InputError, suggestMessages as createSuggestions } from "./suggest";

loadLocalSecrets();

export const suggestMessages = onCall({ cors: true, timeoutSeconds: 20, invoker: "public" }, async (request) => {
  try {
    assertWithinIpLimit(clientIp(request.rawRequest));
    return await createSuggestions(request.data, callGemini);
  } catch (error) {
    if (error instanceof InputError) {
      throw new HttpsError("invalid-argument", error.message);
    }
    if (error instanceof RateLimitError) {
      throw new HttpsError("resource-exhausted", "Too many requests.");
    }
    throw new HttpsError("internal", "Could not suggest messages.");
  }
});
