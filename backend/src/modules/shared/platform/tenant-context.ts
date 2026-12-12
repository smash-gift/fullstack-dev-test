import type { FastifyRequest } from 'fastify';
import type { TenantContext } from '../kernel/index.js';
import { HttpError } from './http-error.js';

declare module 'fastify' {
  interface FastifyRequest {
    tenantContext: TenantContext | undefined;
  }
}

// Fails closed: with no auth plugin registered there is no default tenant to fall back to.
export function requireTenantContext(request: FastifyRequest): TenantContext {
  const context = request.tenantContext;
  if (context === undefined) {
    throw new HttpError(401, 'UNAUTHORIZED', 'Authentication is required');
  }
  return context;
}
