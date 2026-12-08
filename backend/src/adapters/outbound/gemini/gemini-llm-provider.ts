import { ApiError, FinishReason, GoogleGenAI, ThinkingLevel } from "@google/genai";
import type { GenerateContentResponse } from "@google/genai";
import { z } from "zod";
import type { LlmProvider } from "../../../application/ports/llm-provider.js";
import type { LlmFailure } from "../../../domain/llm-failure.js";
import type { Result } from "../../../domain/result.js";
import { LlmOutputSchema } from "./llm-output-schema.js";
import { buildUserContent, SYSTEM_INSTRUCTION } from "./prompt.js";

const MAX_OUTPUT_TOKENS = 512;
const RESPONSE_JSON_SCHEMA = z.toJSONSchema(LlmOutputSchema);

const BLOCKED_FINISH_REASONS: ReadonlySet<FinishReason> = new Set([
  FinishReason.SAFETY,
  FinishReason.RECITATION,
  FinishReason.BLOCKLIST,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.SPII,
]);

type LlmResult = Result<string[], LlmFailure>;

const failure = (error: LlmFailure): LlmResult => ({ ok: false, error });

export function createGeminiLlmProvider(options: {
  apiKey: string | undefined;
  model: string;
}): LlmProvider {
  const { model } = options;
  const apiKey = options.apiKey?.trim();
  if (!apiKey) {
    return { generate: async () => failure({ kind: "config" }) };
  }

  const ai = new GoogleGenAI({
    apiKey,
    // Explicit, so GOOGLE_GENAI_USE_VERTEXAI in the environment cannot switch backends.
    vertexai: false,
    // The application owns retry (SPEC §7.2): one HTTP request per call.
    httpOptions: { retryOptions: { attempts: 1 } },
  });

  return {
    async generate(input, { signal }) {
      if (signal.aborted) return failure({ kind: "timeout" });
      let response: GenerateContentResponse;
      try {
        response = await ai.models.generateContent({
          model,
          contents: buildUserContent(input),
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            responseMimeType: "application/json",
            responseJsonSchema: RESPONSE_JSON_SCHEMA,
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            maxOutputTokens: MAX_OUTPUT_TOKENS,
            abortSignal: signal,
          },
        });
      } catch (error) {
        // Only the kind and status leave this adapter: provider messages are never propagated.
        return failure(signal.aborted ? { kind: "timeout" } : toFailure(error));
      }
      return parseResponse(response);
    },
  };
}

function toFailure(error: unknown): LlmFailure {
  // Anything that is not an HTTP error response is a network or transport problem.
  if (!(error instanceof ApiError)) return { kind: "unavailable" };
  const { status } = error;
  if (status === 429) {
    const retryAfterMs = readRetryDelayMs(error.message);
    return retryAfterMs === undefined
      ? { kind: "rate_limited" }
      : { kind: "rate_limited", retryAfterMs };
  }
  // 408 and 499 are transient upstream conditions, not a problem with our key or request.
  if (status === 408) return { kind: "timeout" };
  if (status >= 500 || status === 499) return { kind: "unavailable", status };
  return { kind: "config", status };
}

// ApiError carries no headers; its message is the JSON error body, which may hold a RetryInfo.
const ErrorBodySchema = z.object({
  error: z.object({
    details: z.array(z.object({ retryDelay: z.string().optional() })),
  }),
});

function readRetryDelayMs(message: string): number | undefined {
  const body = ErrorBodySchema.safeParse(parseJson(message));
  if (!body.success) return undefined;
  const delay = body.data.error.details.find((detail) => detail.retryDelay)?.retryDelay;
  const seconds = /^(\d+(?:\.\d+)?)s$/.exec(delay ?? "")?.[1];
  return seconds === undefined ? undefined : Math.ceil(Number(seconds) * 1000);
}

function parseResponse(response: GenerateContentResponse): LlmResult {
  if (response.promptFeedback?.blockReason) return failure({ kind: "blocked" });

  const finishReason = response.candidates?.[0]?.finishReason;
  if (finishReason === FinishReason.MAX_TOKENS) return failure({ kind: "truncated" });
  if (finishReason && BLOCKED_FINISH_REASONS.has(finishReason)) {
    return failure({ kind: "blocked" });
  }

  const output = LlmOutputSchema.safeParse(parseJson(response.text ?? ""));
  if (!output.success) return failure({ kind: "invalid_output" });
  return { ok: true, value: output.data.suggestions };
}

/** Returns undefined for invalid JSON, which no schema here accepts. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
