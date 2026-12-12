import type {
  FallbackProvider,
  FallbackRequest,
} from '../../../application/ports/fallback-provider.js';
import type { SuggestionSet } from '../../../domain/index.js';
import { buildFallbackCatalog, DEFAULT_TEMPLATES } from './fallback-catalog.js';
import type { FallbackCatalog, RawTemplates } from './fallback-catalog.js';

// Code defaults: the guarantee that a fallback always exists. Keyed by occasion x locale only.
// Relationship and tenant are deliberately ignored: the messages are neutral enough for anyone,
// and the free-text labels of "other" must never reach the output. Tenant-specific templates are
// a different adapter (Firestore) that delegates here when it has nothing for the tenant.
export class DefaultFallbackProvider implements FallbackProvider {
  private readonly catalog: FallbackCatalog;

  // Validates every template eagerly; see buildFallbackCatalog.
  constructor(templates: RawTemplates = DEFAULT_TEMPLATES) {
    this.catalog = buildFallbackCatalog(templates);
  }

  // The lookup is total for a valid request (typed Records over closed unions). `async` so that a
  // forged/malformed request (a cast that bypassed the types) rejects instead of throwing
  // synchronously, which would escape callers that only handle promise rejections.
  // eslint-disable-next-line @typescript-eslint/require-await -- async only to turn throws into rejections
  async fallbackFor(request: FallbackRequest): Promise<SuggestionSet> {
    const { locale, occasion } = request;
    // Widened on purpose: the types say the entry always exists, the runtime check covers casts.
    const byLocale = this.catalog as Partial<
      Record<string, Partial<Record<string, SuggestionSet>>>
    >;
    const entry = byLocale[locale.value]?.[occasion.kind];
    // Unreachable for valid input; reaching it means the catalog and the domain kinds drifted.
    if (entry === undefined) {
      throw new Error(`no fallback template for ${locale.value}/${occasion.kind}`);
    }
    return entry;
  }
}
