/** Runs once when the server boots: fail fast on a bad environment. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { loadServerEnv } = await import("./lib/server-env");
    loadServerEnv();
  }
}
