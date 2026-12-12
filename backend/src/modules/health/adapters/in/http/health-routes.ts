import type { FastifyPluginCallback } from 'fastify';
import type { DependencyStatusReporter, ReadinessState } from '../../../index.js';

export interface HealthRoutesOptions {
  replicaId: string;
  readiness: ReadinessState;
  dependencies: DependencyStatusReporter;
}

export const healthRoutes: FastifyPluginCallback<HealthRoutesOptions> = (app, options, done) => {
  // Liveness only says "the process is up and the event loop answers": no dependency checks here,
  // otherwise a Redis blip would make the orchestrator restart healthy replicas. It also stays 200
  // while draining: the replica is alive, just not taking new traffic.
  app.get('/health/live', () => ({ status: 'ok', replicaId: options.replicaId }));

  // Readiness = process state only (design #4): 200 once booted (routes only exist after boot),
  // 503 as soon as shutdown begins so the load balancer drains this replica. Dependency status is
  // reported in the body but never changes the status code.
  app.get('/health/ready', async (_request, reply) => {
    // Checked first: a draining replica answers 503 without touching Redis.
    if (options.readiness.isShuttingDown) {
      return reply.code(503).send({ status: 'shutting_down', replicaId: options.replicaId });
    }
    const dependencies = await options.dependencies.snapshot();
    return { status: 'ready', replicaId: options.replicaId, dependencies };
  });
  done();
};
