import { z } from 'zod';
import { err, ok } from '../../../../shared/kernel/index.js';
import type { Result, TenantContext, ValidationError } from '../../../../shared/kernel/index.js';
import { Locale, Occasion, Relationship } from '../../../domain/index.js';
import type { SuggestMessagesInput } from '../../../application/suggest-messages-dto.js';

// The schema only checks the outer shape. The value objects own the rules (kinds, label length,
// forbidden characters), so they are not duplicated here and cannot drift. Unknown keys such as a
// `tenantId` are stripped (z.object default): the tenant only ever comes from the auth context.
const kindObject = z.record(z.string(), z.unknown());

export const suggestionsBodySchema = z.object({
  occasion: kindObject,
  relationship: kindObject,
  locale: z.string(),
  regenerate: z.boolean().default(false),
});

const fieldOf = (path: readonly PropertyKey[] | undefined): string =>
  path === undefined || path.length === 0 ? 'body' : path.map(String).join('.');

export function toSuggestMessagesInput(
  body: unknown,
  context: TenantContext,
): Result<SuggestMessagesInput, ValidationError> {
  const parsed = suggestionsBodySchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    // Path only; zod's message is generic and never echoes the submitted value.
    return err({
      code: 'validation',
      field: fieldOf(issue?.path),
      message: 'is missing or has the wrong type',
    });
  }
  const occasion = Occasion.create(parsed.data.occasion);
  if (!occasion.ok) return occasion;
  const relationship = Relationship.create(parsed.data.relationship);
  if (!relationship.ok) return relationship;
  const locale = Locale.create(parsed.data.locale);
  if (!locale.ok) return locale;
  return ok({
    tenant: context.tenant,
    userId: context.userId,
    occasion: occasion.value,
    relationship: relationship.value,
    locale: locale.value,
    regenerate: parsed.data.regenerate,
  });
}
