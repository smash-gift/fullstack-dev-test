import { TenantId } from '../../kernel/index.js';

// Every tenant-owned document lives under tenants/{tenantId}/..., so isolation is a property of
// the path, not of a `where tenantId ==` filter someone can forget. These pure functions are the
// single place that spells the layout out.
const TENANTS_ROOT = 'tenants';

// One path segment, starting with a letter: no "/", no dots (so no ".." or "."), no whitespace,
// and no leading "__" (Firestore reserves names shaped like __x__). A name that could add or drop
// a segment would let a repository escape its tenant. Names are code constants, not user input,
// so a bad one is a programming error and throws instead of returning a Result.
const COLLECTION_NAME = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

// Firestore caps a document id at 1500 bytes and forbids "/", "." and "..", and the __x__ form.
// Control characters are refused too: ids end up in logs and URLs.
const MAX_DOCUMENT_ID_BYTES = 1500;
const RESERVED_DOCUMENT_ID = /^__.*__$/;
const CONTROL_CHARACTERS = /\p{Cc}/u;

// Defence in depth: TenantId is already validated and branded, but this is the last step before a
// path reaches Firestore, so it re-checks instead of trusting the type (a cast or a fake object
// must not be able to smuggle "a/b" into the path).
function checkedTenant(tenantId: TenantId): string {
  // Read once: a getter could answer differently on the check and on the use. instanceof rejects
  // lookalikes outright (TenantId's constructor is private, so only create() makes real ones).
  const value = tenantId instanceof TenantId ? tenantId.value : undefined;
  if (value === undefined || !TenantId.create(value).ok) {
    throw new Error('Invalid tenant id: refusing to build a Firestore path');
  }
  return value;
}

export function tenantDocPath(tenantId: TenantId): string {
  return `${TENANTS_ROOT}/${checkedTenant(tenantId)}`;
}

export function tenantCollectionPath(tenantId: TenantId, name: string): string {
  if (!COLLECTION_NAME.test(name)) {
    throw new Error('Invalid collection name: expected one safe path segment');
  }
  return `${tenantDocPath(tenantId)}/${name}`;
}

export function tenantDocumentPath(tenantId: TenantId, collection: string, id: string): string {
  const path = tenantCollectionPath(tenantId, collection);
  if (
    id === '' ||
    id === '.' ||
    id === '..' ||
    id.includes('/') ||
    RESERVED_DOCUMENT_ID.test(id) ||
    CONTROL_CHARACTERS.test(id) ||
    Buffer.byteLength(id, 'utf8') > MAX_DOCUMENT_ID_BYTES
  ) {
    throw new Error('Invalid document id: expected one safe path segment');
  }
  return `${path}/${id}`;
}
