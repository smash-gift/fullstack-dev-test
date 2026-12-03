import { z } from "zod";
import { requestSuggestions } from "@/lib/server/backend";
import { suggestionRequestSchema, type ErrorResponse } from "@/lib/suggestions/contract";

export async function POST(request: Request) {
  try {
    return await handleSuggestions(request);
  } catch (error) {
    console.error("Unexpected error in /api/suggestions", error);
    const body: ErrorResponse = {
      error: { code: "INTERNAL_ERROR", message: "Something went wrong. Please try again." },
    };
    return Response.json(body, { status: 500 });
  }
}

async function handleSuggestions(request: Request) {
  const json: unknown = await request.json().catch(() => null);
  const parsed = suggestionRequestSchema.safeParse(json);

  if (!parsed.success) {
    const body: ErrorResponse = {
      error: {
        code: "INVALID_INPUT",
        message: "Invalid occasion or relationship",
        fields: z.flattenError(parsed.error).fieldErrors as Record<string, string[]>,
      },
    };
    return Response.json(body, { status: 400 });
  }

  const result = await requestSuggestions(parsed.data, clientIp(request));

  return Response.json(result.body, {
    status: result.status,
    headers: result.retryAfter ? { "Retry-After": result.retryAfter } : undefined,
  });
}

function clientIp(request: Request): string | undefined {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || undefined;
}
