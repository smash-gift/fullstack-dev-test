import type { Logger } from '../../shared/logging/logger.port.js';
import type { TokenVerifier } from '../auth/application/ports/token-verifier.port.js';
import type { SuggestMessagesDeps } from './application/suggest-messages.types.js';
import { SuggestMessages } from './application/suggest-messages.use-case.js';
import type { SuggestionsServices } from './http/http.types.js';
import { createSuggestionsHandler } from './http/suggestions.handler.js';

// The role of a Nest @Module without decorators: the composition root picks
// the adapters, and this wires them into the use case and the handler. The
// adapters are built on the first request, when params and secrets have a
// value.
export function createSuggestionsModule(
  logger: Logger,
  buildDeps: () => SuggestMessagesDeps & { tokenVerifier: TokenVerifier },
) {
  let services: SuggestionsServices | undefined;
  const resolveServices = () => {
    if (!services) {
      const deps = buildDeps();
      services = {
        suggestMessages: new SuggestMessages(deps),
        tokenVerifier: deps.tokenVerifier,
      };
    }
    return services;
  };
  return {
    handler: createSuggestionsHandler({ logger, services: resolveServices }),
  };
}
