import { beforeEach, describe, expect, it } from 'vitest';
import type { TenantId } from '../../shared/kernel/index.js';
import { GetTenant } from '../../tenancy/index.js';
import { AuthenticateRequest } from './authenticate-request.js';
import { FakeTenantRepository, FakeTokenVerifier, aTenant, identity } from './testing/fakes.js';

describe('AuthenticateRequest', () => {
  let verifier: FakeTokenVerifier;
  let tenants: FakeTenantRepository;
  const build = () => new AuthenticateRequest(verifier, new GetTenant(tenants));

  beforeEach(() => {
    verifier = new FakeTokenVerifier();
    tenants = new FakeTenantRepository();
    tenants.put(aTenant());
    verifier.cookies.set('good', identity());
  });

  it('builds the TenantContext from the verified cookie and the tenant record', async () => {
    const result = await build().execute('good');

    expect(result).toEqual({
      ok: true,
      value: {
        userId: 'user-1',
        tenant: {
          id: expect.objectContaining({ value: 'acme' }) as TenantId,
          configVersion: expect.stringMatching(/^[0-9a-f]{16}$/) as string,
          brandVoice: 'Friendly and warm.',
          tone: 'warm',
          monthlyQuota: 50,
        },
      },
    });
  });

  it.each([undefined, '', 'unknown-cookie'])('is unauthenticated for cookie %j', async (cookie) => {
    expect(await build().execute(cookie)).toEqual({
      ok: false,
      error: { code: 'unauthenticated' },
    });
  });

  it.each([undefined, 7, '', 'Acme', '../x', 'a/b'])(
    'is forbidden when the tenantId claim is %j',
    async (tenantClaim) => {
      verifier.cookies.set('good', identity({ tenantClaim }));
      expect(await build().execute('good')).toEqual({
        ok: false,
        error: { code: 'forbidden', reason: 'tenant-claim-invalid' },
      });
    },
  );

  it('is forbidden when the tenant does not exist', async () => {
    verifier.cookies.set('good', identity({ tenantClaim: 'ghost' }));
    expect(await build().execute('good')).toEqual({
      ok: false,
      error: { code: 'forbidden', reason: 'tenant-not-found' },
    });
  });

  it('is forbidden when the stored tenant record is invalid', async () => {
    tenants.markInvalid('acme');
    expect(await build().execute('good')).toEqual({
      ok: false,
      error: { code: 'forbidden', reason: 'tenant-record-invalid' },
    });
  });

  it('is forbidden with tenant-inactive when the tenant is inactive', async () => {
    tenants.put(aTenant({ status: 'inactive' }));
    expect(await build().execute('good')).toEqual({
      ok: false,
      error: { code: 'forbidden', reason: 'tenant-inactive' },
    });
  });

  it('fails closed (auth-unavailable) when the verifier cannot reach Firebase Auth', async () => {
    verifier.unavailable = true;
    expect(await build().execute('good')).toEqual({
      ok: false,
      error: { code: 'auth-unavailable' },
    });
  });

  it('fails closed (auth-unavailable) when the tenant store rejects', async () => {
    tenants.failure = new Error('firestore down');
    expect(await build().execute('good')).toEqual({
      ok: false,
      error: { code: 'auth-unavailable', cause: { name: 'Error' } },
    });
  });

  it('keeps name and code (never the message) of the infrastructure failure for logging', async () => {
    tenants.failure = Object.assign(new Error('secret detail'), { code: 14 });
    const result = await build().execute('good');
    expect(JSON.stringify(result)).not.toContain('secret detail');
    expect(result).toMatchObject({ error: { cause: { name: 'Error', code: '14' } } });
  });

  it('rethrows programming errors from the tenant lookup instead of calling them an outage', async () => {
    tenants.failure = new TypeError('bug');
    await expect(build().execute('good')).rejects.toBeInstanceOf(TypeError);
  });
});
