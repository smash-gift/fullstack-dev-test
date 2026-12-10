import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";

export type AppOptions = {
  logger?: FastifyServerOptions["logger"];
};

export function buildApp(options: AppOptions = {}): FastifyInstance {
  const app = Fastify({ logger: options.logger ?? false });

  app.get("/health", async () => ({ status: "ok" }));

  return app;
}
