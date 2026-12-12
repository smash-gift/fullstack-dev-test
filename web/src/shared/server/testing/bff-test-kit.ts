import { NextRequest } from 'next/server';
import { vi } from 'vitest';

export const ORIGIN = 'http://acme.localhost:3000';
export const API = 'http://api.internal:8080';

interface RequestInit {
  body?: unknown;
  headers?: Record<string, string | undefined>;
  /** Raw body string, for malformed-JSON cases. */
  raw?: string;
}

/** A browser-like same-origin POST to the BFF; every header can be overridden or removed. */
export function bffRequest(path: string, init: RequestInit = {}): NextRequest {
  const headers: Record<string, string | undefined> = {
    host: 'acme.localhost:3000',
    origin: ORIGIN,
    'content-type': 'application/json',
    'x-forwarded-for': '203.0.113.7',
    ...init.headers,
  };
  const clean = Object.fromEntries(
    Object.entries(headers).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
  return new NextRequest(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: clean,
    body: init.raw ?? JSON.stringify(init.body ?? {}),
  });
}

export const upstream = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

/** Replaces global fetch (the server API client's transport) and records every upstream call. */
export function stubUpstream(
  impl: (url: string, init: globalThis.RequestInit) => Promise<Response>,
) {
  const fetchStub = vi.fn((url: string | URL, init?: globalThis.RequestInit) =>
    impl(String(url), init ?? {}),
  );
  vi.stubGlobal('fetch', fetchStub);
  vi.stubEnv('API_URL', API);
  return fetchStub;
}

export const headerOf = (init: globalThis.RequestInit | undefined, name: string): string | null =>
  new Headers(init?.headers).get(name);
