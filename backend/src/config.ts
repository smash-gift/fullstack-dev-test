import 'dotenv/config';

function readNumber(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export interface AppConfig {
  port: number;
  geminiApiKey: string;
  geminiModel: string;
  llmTimeoutMs: number;
  corsOrigin: string;
  rateLimit: {
    windowMs: number;
    max: number;
  };
  cacheTtlMs: number;
}

export const config: AppConfig = {
  port: readNumber(process.env.PORT, 3001),
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() ?? '',
  geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
  llmTimeoutMs: readNumber(process.env.LLM_TIMEOUT_MS, 8000),
  corsOrigin: process.env.CORS_ORIGIN?.trim() || 'http://localhost:3000',
  rateLimit: {
    windowMs: readNumber(process.env.RATE_LIMIT_WINDOW_MS, 60_000),
    max: readNumber(process.env.RATE_LIMIT_MAX, 10),
  },
  cacheTtlMs: readNumber(process.env.CACHE_TTL_MS, 5 * 60_000),
};
