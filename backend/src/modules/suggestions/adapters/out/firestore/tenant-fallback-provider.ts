import type {
  FallbackProvider,
  FallbackRequest,
} from '../../../application/ports/fallback-provider.js';
import { GiftMessage, SuggestionSet } from '../../../domain/index.js';
import { fallbackTemplateId } from './fallback-template-id.js';
import type { TemplateStore } from './template-store.js';

// Minimal logging port: structured fields only, never user free text or template texts.
export interface FallbackLogger {
  warn(event: string, fields?: Readonly<Record<string, string | number>>): void;
}

export const DEFAULT_LOOKUP_DEADLINE_MS = 1000;

// Tenant templates first, code defaults second. This is the last line of defence when the model
// failed, so it must never reject and never stall: any store error, timeout or invalid document
// ends in the injected code-default provider.
export class TenantFallbackProvider implements FallbackProvider {
  private readonly store: TemplateStore;
  private readonly defaults: FallbackProvider;
  private readonly logger: FallbackLogger;
  private readonly deadlineMs: number;

  constructor(deps: {
    readonly store: TemplateStore;
    readonly defaults: FallbackProvider;
    readonly logger: FallbackLogger;
    readonly deadlineMs?: number;
  }) {
    this.store = deps.store;
    this.defaults = deps.defaults;
    this.logger = deps.logger;
    const deadlineMs = deps.deadlineMs ?? DEFAULT_LOOKUP_DEADLINE_MS;
    // A zero, negative or NaN deadline would time out every lookup (or never arm the timer), which
    // silently disables tenant templates: fail at startup instead.
    if (!Number.isFinite(deadlineMs) || deadlineMs <= 0) {
      throw new Error('fallback lookup deadline must be a finite number of ms greater than 0');
    }
    this.deadlineMs = deadlineMs;
  }

  // The logger must never break the no-reject contract: a failing sink is swallowed.
  private safeWarn(event: string, fields: Record<string, string | number>): void {
    try {
      this.logger.warn(event, fields);
    } catch {
      // Nothing sensible left to do: the fallback answer matters more than the log line.
    }
  }

  // Latency note (for the wiring in task 6.6): this lookup (at most deadlineMs, 1 s by default) runs
  // AFTER the model deadline (10 s), so a fallback answer can take about 11 s end to end. That is
  // still under the BFF's 15 s timeout.
  async fallbackFor(request: FallbackRequest): Promise<SuggestionSet> {
    const tenantSet = await this.lookup(request);
    return tenantSet ?? this.defaults.fallbackFor(request);
  }

  private async lookup(request: FallbackRequest): Promise<SuggestionSet | undefined> {
    // The tenant id is an identifier, not user text, so it is safe (and useful) in logs.
    const tenantId = request.tenantId.value;
    let templateId: string;
    let raw: unknown;
    try {
      // Kinds only: the "other" label is user free text and must not drive a lookup.
      templateId = fallbackTemplateId(
        request.occasion.kind,
        request.relationship.kind,
        request.locale.value,
      );
      raw = await withDeadline(this.store.find(request.tenantId, templateId), this.deadlineMs);
    } catch (error) {
      // Only the error class is logged: messages from the SDK can echo paths or data.
      this.safeWarn('fallback.template_lookup_failed', {
        reason: error instanceof DeadlineExceeded ? 'timeout' : 'store_error',
        tenantId,
      });
      return undefined;
    }
    if (raw === undefined) return undefined;
    const parsed = parseTemplate(raw, request);
    if (parsed === undefined) {
      this.safeWarn('fallback.template_invalid', { templateId, tenantId });
      return undefined;
    }
    return parsed;
  }
}

class DeadlineExceeded extends Error {}

// The pending Firestore call cannot be cancelled; the race only stops the caller from waiting.
// The timer is always cleared so it never keeps the process alive.
const withDeadline = <T>(work: Promise<T>, ms: number): Promise<T> => {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new DeadlineExceeded('deadline exceeded'));
    }, ms);
  });
  return Promise.race([work, deadline]).finally(() => {
    clearTimeout(timer);
  });
};

// Stored data is untrusted: it goes through the same factories as model output.
// The descriptive fields must agree with the requested kinds/locale: a document filed under the
// wrong id (a bad import, a manual edit) must not be served for another occasion.
const parseTemplate = (raw: unknown, request: FallbackRequest): SuggestionSet | undefined => {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const doc = raw as {
    occasion?: unknown;
    relationship?: unknown;
    locale?: unknown;
    texts?: unknown;
  };
  if (
    doc.occasion !== request.occasion.kind ||
    doc.relationship !== request.relationship.kind ||
    doc.locale !== request.locale.value
  ) {
    return undefined;
  }
  const texts = doc.texts;
  if (!Array.isArray(texts)) return undefined;
  const messages: GiftMessage[] = [];
  for (const text of texts as unknown[]) {
    const message = GiftMessage.create(text);
    if (!message.ok) return undefined;
    messages.push(message.value);
  }
  const set = SuggestionSet.create(messages);
  return set.ok ? set.value : undefined;
};
