import cors from 'cors';
import express, { type ErrorRequestHandler, type Express } from 'express';
import { createRateLimiter } from './lib/rateLimit';
import type { Logger } from './lib/logger';
import { createSuggestionsRouter } from './routes/suggestions';
import type { SuggestionService } from './services/suggestionService';

export interface AppDependencies {
  suggestionService: SuggestionService;
  logger: Logger;
  corsOrigin: string;
  rateLimit: {
    windowMs: number;
    max: number;
  };
}

export function createApp(deps: AppDependencies): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(cors({ origin: deps.corsOrigin }));
  app.use(express.json({ limit: '16kb' }));

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use(
    '/api/suggestions',
    createRateLimiter(deps.rateLimit),
    createSuggestionsRouter({ suggestionService: deps.suggestionService }),
  );

  app.use((_req, res) => {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Route not found' },
    });
  });

  const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    if (error instanceof SyntaxError && 'body' in error) {
      res.status(400).json({
        error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON' },
      });
      return;
    }

    const status = (error as { status?: unknown }).status;

    if (status === 413) {
      res.status(413).json({
        error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body must be smaller than 16kb' },
      });
      return;
    }

    deps.logger.error('unhandled_error', {
      message: error instanceof Error ? error.message : String(error),
    });

    res.status(500).json({
      error: { code: 'INTERNAL', message: 'Unexpected server error' },
    });
  };

  app.use(errorHandler);

  return app;
}
