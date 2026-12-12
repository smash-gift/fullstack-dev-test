import { describe, expect, it } from 'vitest';
import { TenantId } from '../../../../shared/kernel/index.js';
import type { FallbackProvider } from '../../../application/ports/fallback-provider.js';
import { Locale, Occasion, Relationship } from '../../../domain/index.js';
import type { LocaleCode, OccasionKind, RelationshipKind } from '../../../domain/index.js';
import { unwrap } from '../../../domain/testing.js';
import { DefaultFallbackProvider } from '../default-fallback/default-fallback-provider.js';
import { fallbackTemplateId } from './fallback-template-id.js';

// What each backend (in-memory fake, Firestore emulator) must offer to the shared suite.
export interface FallbackContractHarness {
  provider(): FallbackProvider;
  // Stores raw document data for a tenant, under the given template id.
  put(tenantId: string, templateId: string, data: unknown): Promise<void>;
}

const CODE_DEFAULT_PROBE = { occasion: 'birthday', locale: 'en' } as const;

const request = (
  tenant: string,
  occasion: OccasionKind,
  relationship: unknown,
  locale: LocaleCode,
) => ({
  tenantId: unwrap(TenantId.create(tenant)),
  occasion: unwrap(Occasion.create({ kind: occasion })),
  relationship: unwrap(Relationship.create(relationship)),
  locale: unwrap(Locale.create(locale)),
});

const kind = (k: RelationshipKind): unknown => ({ kind: k });
const TENANT_TEXTS = ['Tenant text one, warm and short.', 'Tenant text two, also short.'];
const templateDoc = (texts: unknown, relationship: RelationshipKind = 'friend') => ({
  occasion: 'birthday',
  relationship,
  locale: 'en',
  texts,
});

// The expected answer when no tenant template applies: exactly the code default for the request.
const codeDefault = (req: ReturnType<typeof request>) =>
  new DefaultFallbackProvider().fallbackFor(req);
const texts = (set: { items: readonly { text: string }[] }) => set.items.map((m) => m.text);

// The same behaviour must hold for every FallbackProvider backed by tenant templates. `setup`
// returns a fresh harness with unique tenant ids per call where the backend is shared.
export function runFallbackProviderContract(
  name: string,
  setup: () => { harness: FallbackContractHarness; tenant: (label: string) => string },
): void {
  describe(`FallbackProvider contract: ${name}`, () => {
    const id = fallbackTemplateId('birthday', 'friend', 'en');

    it('serves the tenant template when one exists', async () => {
      const { harness, tenant } = setup();
      const t = tenant('acme');
      await harness.put(t, id, templateDoc(TENANT_TEXTS));
      const set = await harness
        .provider()
        .fallbackFor(request(t, 'birthday', kind('friend'), 'en'));
      expect(texts(set)).toEqual(TENANT_TEXTS);
    });

    it('falls back to the code default when the tenant has no template', async () => {
      const { harness, tenant } = setup();
      const req = request(tenant('acme'), CODE_DEFAULT_PROBE.occasion, kind('friend'), 'en');
      const set = await harness.provider().fallbackFor(req);
      expect(set.equals(await codeDefault(req))).toBe(true);
    });

    it('never serves another tenant template (isolation)', async () => {
      const { harness, tenant } = setup();
      const acme = tenant('acme');
      const globex = tenant('globex');
      await harness.put(acme, id, templateDoc(TENANT_TEXTS));
      const req = request(globex, 'birthday', kind('friend'), 'en');
      const set = await harness.provider().fallbackFor(req);
      expect(set.equals(await codeDefault(req))).toBe(true);
    });

    it('matches on the exact relationship and locale, not a neighbouring one', async () => {
      const { harness, tenant } = setup();
      const t = tenant('acme');
      await harness.put(t, id, templateDoc(TENANT_TEXTS));
      const provider = harness.provider();
      for (const other of [
        request(t, 'birthday', kind('partner'), 'en'),
        request(t, 'birthday', kind('friend'), 'es'),
        request(t, 'wedding', kind('friend'), 'en'),
      ]) {
        expect((await provider.fallbackFor(other)).equals(await codeDefault(other))).toBe(true);
      }
    });

    it.each([
      ['texts missing', {}],
      ['texts not an array', { texts: 'hello' }],
      ['a single text', templateDoc(['only one'])],
      ['too many texts', templateDoc(['a one', 'b two', 'c three', 'd four'])],
      ['non-string text', templateDoc(['fine text', 42])],
      ['empty text', templateDoc(['fine text', '   '])],
      ['text over the limit', templateDoc(['fine text', 'x'.repeat(500)])],
      ['duplicate texts', templateDoc(['same text', 'same text'])],
      ['occasion mismatch', { ...templateDoc(TENANT_TEXTS), occasion: 'wedding' }],
      ['relationship mismatch', { ...templateDoc(TENANT_TEXTS), relationship: 'partner' }],
      ['locale mismatch', { ...templateDoc(TENANT_TEXTS), locale: 'es' }],
      ['texts is an object', { texts: { 0: 'a one', 1: 'b two' } }],
    ])(
      'falls back to the code default when the stored document is invalid (%s)',
      async (_n, bad) => {
        const { harness, tenant } = setup();
        const t = tenant('acme');
        await harness.put(t, id, bad);
        const req = request(t, 'birthday', kind('friend'), 'en');
        const set = await harness.provider().fallbackFor(req);
        expect(set.equals(await codeDefault(req))).toBe(true);
      },
    );

    it('looks up "other" by kind and never uses its label', async () => {
      const { harness, tenant } = setup();
      const t = tenant('acme');
      const otherId = fallbackTemplateId('birthday', 'other', 'en');
      await harness.put(t, otherId, templateDoc(TENANT_TEXTS, 'other'));
      // A document named after the label must not be reachable.
      await harness.put(
        t,
        fallbackTemplateId('birthday', 'friend', 'en'),
        templateDoc(['Wrong one', 'Wrong two']),
      );
      const label = 'friend';
      const set = await harness
        .provider()
        .fallbackFor(request(t, 'birthday', { kind: 'other', label }, 'en'));
      expect(texts(set)).toEqual(TENANT_TEXTS);
    });

    it('never rejects, for any valid request', async () => {
      const { harness, tenant } = setup();
      await expect(
        harness
          .provider()
          .fallbackFor(
            request(tenant('acme'), 'thank-you', { kind: 'other', label: 'a mentor' }, 'pt-BR'),
          ),
      ).resolves.toHaveProperty('size');
    });
  });
}
