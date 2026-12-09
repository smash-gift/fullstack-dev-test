import type { Logger } from '../../../shared/logging/logger.port.js';
import type { TokenVerifier } from '../../auth/application/ports/token-verifier.port.js';
import type { SuggestMessages } from '../application/suggest-messages.use-case.js';

// The parts of express's Request and Response the handler uses, so tests need
// no server.
export interface HttpRequest {
  method: string;
  body: unknown;
  get(name: string): string | undefined;
}

export interface HttpResponse {
  status(code: number): HttpResponse;
  set(field: string, value: string): HttpResponse;
  json(body: unknown): void;
}

export type HttpHandler = (
  request: HttpRequest,
  response: HttpResponse,
) => Promise<void>;

export interface HttpReply<Body> {
  status: number;
  headers: Record<string, string>;
  body: Body;
}

export interface SuggestionsServices {
  suggestMessages: SuggestMessages;
  tokenVerifier: TokenVerifier;
}

export interface SuggestionsHandlerDeps {
  logger: Logger;
  // Called on each request, so a failure to build the services is answered
  // like any other error.
  services: () => SuggestionsServices;
}
