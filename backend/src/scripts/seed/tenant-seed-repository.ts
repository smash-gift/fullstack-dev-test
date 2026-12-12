import type { Firestore } from 'firebase-admin/firestore';
import { TenantId } from '../../modules/shared/kernel/index.js';
import { TenantScopedRepository } from '../../modules/shared/platform/firestore/tenant-scoped-repository.js';
import type { TenantSeed } from './seed-data.js';
import { fallbackTemplateId } from '../../modules/suggestions/adapters/out/firestore/index.js';
import {
  computeConfigVersion,
  FirestoreTenantRepository,
} from '../../modules/tenancy/adapters/out/firestore/index.js';
import { Tenant } from '../../modules/tenancy/index.js';
import type { Result } from '../../modules/shared/kernel/index.js';

const TEMPLATES = 'fallbackTemplates';

// Seed data is code we ship: an invalid entry is a bug to fail on loudly, not an outcome to handle.
const must = <T>(
  result: Result<T, { readonly field: string; readonly message: string }>,
  id: string,
): T => {
  if (!result.ok) {
    throw new Error(`seed tenant ${id} is invalid: ${result.error.field} ${result.error.message}`);
  }
  return result.value;
};

const trustedId = (value: string): TenantId => {
  const created = TenantId.create(value);
  if (!created.ok) throw new Error(`seed tenant id is invalid: ${value}`);
  return created.value;
};

// Seeding runs before any request exists, so it uses the ForTrustedTenantId accessors: the ids
// come from the typed constants above, never from a client.
// Owns the seed's templates only; the tenant document itself goes through tenancy's repository, so
// the schema and the configVersion rule live in one place.
export class TenantSeedRepository extends TenantScopedRepository {
  private readonly tenants: FirestoreTenantRepository;

  // The base constructor is protected; a public one is needed to instantiate it.
  constructor(deps: { readonly db: Firestore }) {
    super(deps.db);
    this.tenants = new FirestoreTenantRepository({ db: deps.db });
  }

  async upsert(seed: TenantSeed): Promise<void> {
    const id = trustedId(seed.id);
    // The version is derived inside Tenant.create from the NORMALISED text that gets stored, so
    // padded or oddly spaced seed text still yields the version a reader derives from the document.
    const tenant = must(
      Tenant.create(
        {
          id,
          name: seed.name,
          status: 'active',
          brandVoice: seed.brandVoice,
          defaultTone: seed.defaultTone,
          defaultLocale: seed.defaultLocale,
          monthlyQuota: seed.monthlyQuota,
        },
        computeConfigVersion,
      ),
      seed.id,
    );
    await this.tenants.save(tenant);

    for (const template of seed.fallbackTemplates) {
      // The id comes from the same builder the Firestore fallback provider reads with, so the
      // writer and the reader cannot drift apart.
      const templateId = fallbackTemplateId(
        template.occasion,
        template.relationship,
        template.locale,
      );
      await this.docRefForTrustedTenantId(id, TEMPLATES, templateId).set({
        occasion: template.occasion,
        relationship: template.relationship,
        locale: template.locale,
        texts: [...template.texts],
      });
    }

    // Prune templates dropped from the seed so the final state equals the seed exactly.
    const keep = new Set(
      seed.fallbackTemplates.map((t) => fallbackTemplateId(t.occasion, t.relationship, t.locale)),
    );
    const existing = await this.collectionForTrustedTenantId(id, TEMPLATES).get();
    for (const doc of existing.docs) {
      if (!keep.has(doc.id)) await this.docRefForTrustedTenantId(id, TEMPLATES, doc.id).delete();
    }
  }
}
