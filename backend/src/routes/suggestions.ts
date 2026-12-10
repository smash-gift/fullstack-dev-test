import { Router } from 'express';
import { z } from 'zod';
import type { SuggestionService } from '../services/suggestionService';

const suggestionRequestSchema = z.object({
  occasion: z
    .string({ required_error: 'occasion is required', invalid_type_error: 'occasion must be a string' })
    .trim()
    .min(1, 'occasion must not be empty')
    .max(80, 'occasion must have at most 80 characters'),
  relationship: z
    .string({
      required_error: 'relationship is required',
      invalid_type_error: 'relationship must be a string',
    })
    .trim()
    .min(1, 'relationship must not be empty')
    .max(80, 'relationship must have at most 80 characters'),
});

export function createSuggestionsRouter(deps: { suggestionService: SuggestionService }): Router {
  const router = Router();

  router.post('/', async (req, res, next) => {
    const parsed = suggestionRequestSchema.safeParse(req.body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      res.status(400).json({
        error: {
          code: 'INVALID_INPUT',
          message: firstIssue?.message ?? 'Invalid request body',
        },
      });
      return;
    }

    try {
      const result = await deps.suggestionService.suggest(parsed.data);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
