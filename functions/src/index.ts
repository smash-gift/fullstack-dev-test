import { onCall, HttpsError } from "firebase-functions/v2/https";
import { loadLocalSecrets } from "./env";
import { callGemini } from "./gemini";
import { InputError, suggestMessages as createSuggestions } from "./suggest";

loadLocalSecrets();

export const suggestMessages = onCall({ cors: true, timeoutSeconds: 20, invoker: "public" }, async (request) => {
  try {
    return await createSuggestions(request.data, callGemini);
  } catch (error) {
    if (error instanceof InputError) {
      throw new HttpsError("invalid-argument", error.message);
    }
    throw new HttpsError("internal", "Could not suggest messages.");
  }
});
