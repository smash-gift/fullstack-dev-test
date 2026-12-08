import { Router } from "express";

/** GET /health: 200 when Redis answers PING, 503 otherwise. Never calls the LLM. */
export function healthRouter(checkRedis: () => Promise<boolean>): Router {
  const router = Router();
  router.get("/health", async (_req, res) => {
    const healthy = await Promise.resolve()
      .then(checkRedis)
      .catch(() => false);
    res.status(healthy ? 200 : 503).json({ status: healthy ? "ok" : "unavailable" });
  });
  return router;
}
