// Manual latency check against the live Gemini API. Not part of the test suite: it costs real calls.
// Usage: GEMINI_API_KEY=... LLM_MODEL=gemini-3.5-flash-lite npm run latency-check
import { createGeminiLlmProvider } from "../backend/src/adapters/outbound/gemini/gemini-llm-provider.js";
import { filterMessages } from "../backend/src/domain/message-rules.js";

const CALLS = 10;
/** Far above the app's timeout, so slow calls are measured instead of cut off. */
const CEILING_MS = 30_000;
const THRESHOLDS_MS = [4000, 7000];

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) throw new Error("GEMINI_API_KEY is required");
const model = process.env.LLM_MODEL ?? "gemini-3.5-flash-lite";

// The adapter is called directly: no pool, no retry, no fallback.
const llm = createGeminiLlmProvider({ apiKey, model });
const input = { occasion: "Birthday", relationship: "Friend" };

const durations: number[] = [];
const succeeded: number[] = [];
let sample: string[] | undefined;
let validMessages = 0;
let totalMessages = 0;

console.log(`model=${model}`);
for (let call = 1; call <= CALLS; call++) {
  const startedAt = performance.now();
  const result = await llm.generate(input, { signal: AbortSignal.timeout(CEILING_MS) });
  const ms = Math.round(performance.now() - startedAt);

  if (result.ok) {
    succeeded.push(ms);
    sample ??= result.value;
    totalMessages += result.value.length;
    validMessages += filterMessages(result.value).length;
  }
  // A fast error says nothing about generation time, but a timeout does.
  if (result.ok || result.error.kind === "timeout") durations.push(ms);

  const status = !result.ok && "status" in result.error ? ` ${result.error.status}` : "";
  console.log(`  #${call} ${ms} ms ${result.ok ? "ok" : result.error.kind + status}`);
}

durations.sort((a, b) => a - b);
/** Nearest-rank percentile. */
const percentile = (p: number) => durations[Math.ceil((p / 100) * durations.length) - 1] ?? NaN;

console.log(`ok=${succeeded.length}/${CALLS}`);
console.log(`p50=${percentile(50)} ms p95=${percentile(95)} ms max=${durations.at(-1) ?? NaN} ms`);
for (const limit of THRESHOLDS_MS) {
  const within = succeeded.filter((ms) => ms <= limit).length;
  console.log(`succeeded within ${limit / 1000} s: ${within}/${CALLS}`);
}
console.log(`messages passing the app's filter: ${validMessages}/${totalMessages}`);
console.log("sample:");
for (const message of sample ?? []) console.log(`  - ${message}`);
