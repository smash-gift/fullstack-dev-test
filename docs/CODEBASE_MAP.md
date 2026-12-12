# Codebase map

Last updated: 2026-12-12, after Stories S2-S6 (backend complete). Generated from the
cartographer scripted phases (`.cartographer/`, gitignored: `project-map.json`, `class_diagram.mmd`,
`segments.mmd`, `endpoints.md`) plus a manual pass. Re-run when a Story closes.

## Shape

npm workspaces monorepo. `backend/` (Fastify + TypeScript, modular monolith, hexagon per module) is where the
code is; `web/` (Next.js) is a placeholder until S9. `firebase/` holds the Firestore rules tests; `tools/` holds
the board script, lint/depcruise guards and their tests.

Dependency rule (dependency-cruiser + ESLint): `adapters/in → application → domain ← adapters/out`;
modules talk only through `index.ts`; `domain`/`application` never import Fastify, firebase-admin, Redis or
the Gemini SDK; `app.ts`, `main.ts`, `composition/` and `scripts/` are composition roots.

## Backend modules (`backend/src/modules/`)

| Module | Layer | Key files | What it does |
|---|---|---|---|
| `shared/kernel` | core | `tenant-id.ts`, `tenant-context.ts`, `result.ts`, `validation-error.ts`, `clock.ts`, `id-generator.ts` | `TenantId` VO (branded, `^[a-z0-9-]{1,40}$`), `TenantContext`, `Result`, ports for time and ids |
| `shared/platform` | infra | `config.ts`, `logger.ts`, `http-error.ts`, `tenant-context.ts`, `firebase-admin.ts` | Env config (zod; emulator/production guards), pino logger, error envelope + root handlers, Fastify `tenantContext` decoration (fail-closed 401), Admin SDK clients |
| `shared/platform/firestore` | infra | `tenant-scoped-repository.ts`, `tenant-paths.ts` | The ONLY place allowed to touch the raw Firestore API; builds `tenants/{tenantId}/...` with validated segments |
| `tenancy` | domain + application + adapter out | `domain/tenant.ts`, `brand-voice.ts`, `application/get-tenant.ts`, `adapters/out/firestore/{tenant-document,firestore-tenant-repository,config-version}.ts` | `Tenant` aggregate (active/inactive), `BrandVoice`/`Tone`/`TenantLocale` VOs, `GetTenant` (not-found / record-invalid / infra rejection); Firestore schema with `configVersion` always derived from brand voice + tone |
| `identity` | application + adapters | `application/{authenticate-request,create-session,end-session}.ts`, `adapters/out/firebase/*`, `adapters/in/http/{identity-routes,auth-plugin}.ts` | Session cookies (5 days, sign-in ≤ 5 min, checkRevoked), `AuthenticateRequest` → `TenantContext`, `POST /v1/auth/session` and `/logout`, auth hook (`onRequest`, exact public allowlist, `X-Forwarded-Host` subdomain must equal the claim) |
| `health` | application + adapter in | `application/{readiness-state,dependency-status}.ts`, `adapters/in/http/health-routes.ts` | `GET /health/live`; `GET /health/ready` = process state only (503 while shutting down), Redis/Firestore status in the body (cached 200 ms probes) |
| `suggestions/domain` | domain | `occasion.ts`, `relationship.ts`, `locale.ts`, `gift-message.ts`, `suggestion-set.ts`, `kind-input.ts` | Value objects; "other" + free label (NFKC, no prompt delimiters) |
| `suggestions/application` | application | `suggest-messages.ts`, `ports/*`, `suggest-messages-mapper.ts`, `tenant-snapshot.ts` | `SuggestMessages` use case: cache → lock → re-read → quota → model → fallback; single-flight per replica (#16a) + `CrossReplicaGuard` Redis lock with takeover (#16b, #24); ports `MessageGenerator`, `SuggestionCache`, `UsageQuota`, `SuggestionHistoryRepository`, `FallbackProvider`, `UseCaseEvents` |
| `suggestions/adapters/in/http` | adapter in | `suggestions-routes.ts`, `suggestions-request.ts` | `POST /v1/suggestions` (zod shape, VO rules, 16 KiB limit, envelope errors, 429 `Retry-After`) |
| `suggestions/adapters/out/default-fallback` | adapter out | `default-fallback-provider.ts`, `fallback-catalog.ts`, `templates.*.ts` | Code-default templates (occasion × locale), validated at startup |
| `suggestions/adapters/out/firestore` | adapter out | `tenant-fallback-provider.ts`, `firestore-template-store.ts`, `fallback-template-id.ts` | Tenant templates first (by deterministic id), code defaults second; never rejects (1 s deadline) |
| `suggestions/adapters/out/llm` | adapter out | `prompt-builder.ts` | Provider-neutral, pure prompt builder: fixed system instruction + one `<request_data>` JSON block for untrusted values (brackets, separators, invisible chars escaped), `PROMPT_VERSION` pinned by per-locale fingerprints, `RESPONSE_LIMITS` from domain constants. `adapters/out/gemini/` (5.2) owns the SDK call and resilience |

| `suggestions/adapters/out/gemini` | adapter out | `gemini-message-generator.ts`, `resilient-message-generator.ts` | Gemini call (schema + zod + domain validation, transient/permanent mapping, `retryAfterMs`) wrapped by cockatiel: deadline 10 s → bulkhead(10,20) → breaker (>50 %) → retry (full jitter, Retry-After) → 4 s cooperative timeout (#21) |
| `suggestions/adapters/out/redis` | adapter out | `redis-suggestion-cache.ts`, `redis-usage-quota.ts`, `redis-generation-lock.ts`, `cache-key.ts` | Cache 1 h (hashed key), atomic monthly quota with tickets (Lua), generation lock (SET NX PX + compare-and-delete); fail fast, fail open |
| `suggestions/adapters/out/firestore` (history) | adapter out | `firestore-suggestion-history-repository.ts` | `tenants/{t}/suggestionRequests/{requestId}` via `create()`, 2 s deadline |
| `suggestions/adapters/out/observability` | adapter out | `log-use-case-events.ts` | `info('metric', …)`: `fallback_total`, `dependency_error_total`, `quota_exceeded_total`, `circuit_state` |
| `shared/platform/http` | adapter in | `rate-limit-plugin.ts`, `resilient-rate-limit-store.ts` | Per IP (120, auth 20) before auth; per user 10 / tenant 60 on generation routes; Redis store with LRU local fallback and 5 s latch (#22) |

## Composition (`backend/src/composition/`)

`message-generator-factory.ts`: `createMessageGenerator(config, deps)` is the `LLM_PROVIDER` swap point (no key -> `DisabledMessageGenerator`, else Gemini wrapped in cockatiel). New provider: add the enum value in `config.ts`, an adapter implementing `MessageGenerator` that passes `adapters/out/llm/message-generator.contract.ts`, and a case in the factory's exhaustive `switch`.

`container.ts`: `createContainer` builds every dependency once per process (one Redis client shared by cache, quota, lock and rate limit; one `SuggestMessages`). `app.ts` registers helmet → error handlers → health → rate limit → auth → identity routes → suggestion routes; `trustProxy` from `TRUST_PROXY`. `shutdown.ts`: SIGTERM → not ready → drain → close → exit.

## Scripts

`backend/src/scripts/seed/`: emulator-only idempotent seed (`npm run seed`): tenants `acme`/`globex`, tenant
fallback templates, one demo user each with a `tenantId` claim. Refuses non-`demo-` projects or missing
emulator hosts.

## Firestore layout

```
tenants/{tenantId}                         name, status, brandVoice, defaultTone, defaultLocale, monthlyQuota, configVersion
tenants/{tenantId}/fallbackTemplates/{id}  occasion, relationship, locale, texts[2..3]   (id = occasion-relationship-locale)
```

`firestore.rules` denies every client access (Firestore is reached only through the Admin SDK).

## HTTP endpoints

| Method | Path | Status |
|---|---|---|
| GET | `/health/live` | live |
| POST | `/v1/suggestions` | adapter + tests; wiring in 6.6 |
| POST | `/v1/auth/session` | ID token → session cookie (returned in body for the BFF) |
| POST | `/v1/auth/logout` | revokes the user's refresh tokens |

## Guards worth knowing

- `eslint.tenant-isolation.cjs`: `tenant-isolation/no-raw-firestore` (raw `collection/doc/batch/parent/...`
  forbidden in `backend/src`, cannot be disabled by comment) and `no-dynamic-firebase-admin`.
- `.dependency-cruiser.cjs`: layer and module-boundary rules, with fixtures in `tools/depcruise-fixtures/`.
- `backend/src/stateless.int.test.ts`: two replicas (own buildApp + container each) on one Redis prove sessions,
  quota, rate limits, cache and the generation lock live in shared state, not in process memory.
- `npm test` = unit only (no Java); `npm run test:integration` runs inside `firebase emulators:exec`.

## Not built yet

Docker/Traefik (S7), web app (S9), feedback (S11), CI (S12).
