// The API is not public: the BFF/Traefik sets X-Forwarded-Host from the browser's Host. If a
// comma list arrives (proxy chain) the first entry is the original client-facing host. Returns
// the first DNS label (`acme.localhost:3000` -> `acme`), or undefined when there is none.
export function tenantSlugFromForwardedHost(
  header: string | string[] | undefined,
): string | undefined {
  const raw = Array.isArray(header) ? header[0] : header;
  const first = raw?.split(',')[0]?.trim().toLowerCase();
  if (first === undefined || first === '') return undefined;
  const host = first.replace(/:\d+$/, '');
  const label = host.split('.')[0];
  return label === undefined || label === '' ? undefined : label;
}
