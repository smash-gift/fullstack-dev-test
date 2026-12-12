const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * Display-only tenant slug: the first label of the Host ("acme" for acme.localhost:3000).
 * The Host is client-controlled, so this value must never drive authorisation or data access:
 * the API derives and enforces the real tenant. The label shape check keeps odd input out of
 * the page, and hosts without a subdomain (localhost, IPs) yield undefined.
 */
export function tenantSlugFromHost(host: string | null | undefined): string | undefined {
  if (host === null || host === undefined) return undefined;
  const hostname = host.toLowerCase().replace(/:\d+$/, '');
  const labels = hostname.split('.');
  // A bare name ("localhost") has no subdomain; an IPv4 literal looks like labels but is not one.
  if (labels.length < 2 || /^\d+(\.\d+){3}$/.test(hostname)) return undefined;
  // "example.com" is an apex domain, not a tenant: a tenant host needs a label in front of a
  // registrable domain (3+ labels), except under localhost for local development.
  if (labels.length < 3 && labels.at(-1) !== 'localhost') return undefined;
  const [first] = labels;
  // `www` is a conventional alias of the apex, never a tenant.
  return first !== undefined && first !== 'www' && LABEL.test(first) ? first : undefined;
}
