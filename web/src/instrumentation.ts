/**
 * Runs once when the Next server starts: validates the server env so a bad API_BASE_URL stops
 * the app at boot instead of turning every request into a 503 (SPEC §12). Next only logs an
 * error thrown here and keeps serving, so the process exits explicitly.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { getServerEnv } = await import("./server/env");
  try {
    getServerEnv();
  } catch (error) {
    // The message names the invalid variables, never their values.
    const cause = error instanceof Error ? error.message : "unknown";
    console.error(JSON.stringify({ level: "error", msg: "invalid configuration", cause }));
    process.exit(1);
  }
}
