import type { ParsedInput } from "./catalog";
import { buildPrompt } from "./suggest";

export const GEMINI_MODEL = "gemini-3.5-flash-lite";

export class LlmHttpError extends Error {
  constructor(readonly status: number) {
    super(`LLM HTTP ${status}`);
    this.name = "LlmHttpError";
  }
}

export async function callGemini(input: ParsedInput, signal: AbortSignal): Promise<string[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("missing GEMINI_API_KEY");

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: buildPrompt(input) }] }],
        generationConfig: {
          temperature: 0.8,
          maxOutputTokens: 1024,
          responseMimeType: "application/json",
        },
      }),
      signal,
    },
  );

  if (!response.ok) throw new LlmHttpError(response.status);

  const body = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = body.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
  return parseModelText(text);
}

export function parseModelText(text: string): string[] {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const parsed = JSON.parse(trimmed) as unknown;
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && "suggestions" in parsed
      ? (parsed as { suggestions?: unknown }).suggestions
      : null;
  if (!Array.isArray(list)) throw new Error("unexpected model shape");
  return list.filter((item): item is string => typeof item === "string");
}
