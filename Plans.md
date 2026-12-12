# Plans.md — Smash gift message suggestions

Source of truth: [`docs/superpowers/specs/2026-12-10-smash-gift-messages-design.md`](docs/superpowers/specs/2026-12-10-smash-gift-messages-design.md)
(product contract) and [`docs/plano-teste-smash.md`](docs/plano-teste-smash.md) (detailed plan, in Portuguese).

Spec skip reason: no root `spec.md`; the approved design doc above is the product contract (precedence: design > Plans.md).

Board: GitHub Project "Smash — Full Stack AI-First" — **Epic > Story > Task**, columns **Todo / In Progress / Done**.
Each Story below = one phase; each row = one Task issue. Status markers: `cc:TODO` → `cc:WIP` → `cc:done`; `cc:cut` = removed from scope (2026-12-12, user decision to save tokens: 10.1, 10.2, 13.1, the whole S11 and the whole S12). Since then each task gets ONE reviewer (critical-adversarial-review).

## Definition of Done (every task)

1. TDD: test written first and seen failing, then green (`[skip:tdd]` tasks excepted).
2. `npm run lint`, `npm run typecheck`, `npm test` green at the root; `depcruise` green once it exists.
3. Review in parallel (read-only): `critical-adversarial-review` + `code-reviewer` + `revisor-regras-smash`
   (+ `security-auditor` on `[feature:security]`). Confirmed findings fixed by the task owner.
4. Commit (English, Conventional Commits) + push; card moved to Done; Story/Epic follow first/last task.
5. Story closed → cartographer updates `docs/CODEBASE_MAP.md`; archify diagram updated when the Story changes it.

## Epics

| Epic | Stories |
|---|---|
| E1 Foundation | S0, S1, S2 |
| E2 Backend core | S3, S4, S5 |
| E3 Resilience & infrastructure | S6, S7, S8 |
| E4 Frontend & feedback | S9, S10, S11 |
| E5 Delivery | S12, S13 |

---

## S0 — Planning & workflow setup (Epic E1) · owner: orchestrator

| Task | Content | DoD | Depends | Status |
|---|---|---|---|---|
| 0.1 | [skip:tdd] Brainstorm, design doc, plan update | 19 decisions recorded in design + plan | - | cc:done |
| 0.2 | [skip:tdd] GitHub Project board with Epics/Stories/Tasks as sub-issues (`tools/board.py`) | Board exists; every row of this file is an issue | 0.1 | cc:done |
| 0.3 | [skip:tdd] Switch context tooling to CodeGraph; add `revisor-regras-smash` agent; update CLAUDE.md | `.mcp.json` without code-review-graph; agent file present | 0.1 | cc:done |
| 0.4 | [skip:tdd] Architecture review of the design (`architect-reviewer`) | Findings triaged; design updated if needed | 0.1 | cc:done |

## S1 — Monorepo & quality baseline (Epic E1) · agent: `typescript-pro`

| Task | Content | DoD | Depends | Status |
|---|---|---|---|---|
| 1.1 | npm workspaces (`backend`, `web`), TS strict, shared tsconfig, ESLint + Prettier, Vitest; root scripts `lint`/`typecheck`/`test` (= `test:unit`, no Java) and `test:integration` (emulators + Redis) | `lint`, `typecheck`, `test` green at root with a sample test | 0.2 | cc:done |
| 1.2 | dependency-cruiser: modules only via `index.ts`; `domain`/`application` never import adapters or infra libs (fastify, @google/genai, firebase-admin, ioredis) | `npm run depcruise` green; a deliberate violation makes it fail | 1.1 | cc:done |
| 1.3 | Backend skeleton: Fastify app factory, env config validated by zod (`GEMINI_API_KEY` optional), pino logger (`requestId`, `replicaId`), `GET /health/live` | `inject()` test for `/health/live`; invalid env fails fast; missing Gemini key does not | 1.1 | cc:done |
| 1.4 | [skip:tdd] `.env.example`, secrets in `.gitignore`, gitleaks config | gitleaks passes; no secret tracked | 1.1 | cc:done |

## S2 — Firebase emulators & seed (Epic E1) · agent: `backend-developer`

| Task | Content | DoD | Depends | Status |
|---|---|---|---|---|
| 2.1 | [feature:security] `firebase.json` (Firestore + Auth emulators, project `demo-smash`), `firestore.rules` deny-all, `firestore.indexes.json` | Rules test (`@firebase/rules-unit-testing`) proves browser access denied; `test:integration` drops `--passWithNoTests` and runs via `firebase emulators:exec` | 1.1 | cc:done |
| 2.2 | [feature:security] `shared/kernel` (`TenantId` VO `^[a-z0-9-]{1,40}$`, `TenantContext`, errors, `Clock`, `IdGenerator`) and `shared/platform` (Admin SDK clients); `TenantScopedRepository` base (`tenants/{tenantId}/...` only); lint rule forbidding `collection`/`doc`/`collectionGroup`/`getAll`/`runTransaction` outside it (rule scoped to `backend/src/**`; `firebase/**` rules tests use the client SDK on purpose) | Unit tests on `TenantId` and path building; lint fails on each forbidden call | 2.1, 1.2 | cc:done |
| 2.3 | Idempotent seed: tenants `acme` (warm, en) and `globex` (formal, pt-BR) with brand voice, tone, quota, fallback templates; one demo user each with `tenantId` claim | Seed runs twice without duplicates; emulator test reads both tenants and claims | 2.2 | cc:done |

## S3 — Tenancy & identity (Epic E2) · agents: `typescript-pro` (3.1), `security-engineer` (3.2, 3.3)

| Task | Content | DoD | Depends | Status |
|---|---|---|---|---|
| 3.1 | `tenancy` module: `Tenant` aggregate, `BrandVoice` VO, `TenantRepository` port + Firestore adapter, `GetTenant`; also move the tenant document schema/mapper and `configVersion` rule from `scripts/seed` into tenancy `adapters/out`, and have the seed call it | Domain tests + port contract test (fake × Firestore emulator) | 2.3 | cc:done |
| 3.2 | [feature:security] `identity` module: `TokenVerifier` port, `FirebaseSessionCookieVerifier`, `AuthenticateRequest` → `TenantContext`; `POST /v1/auth/session`, `POST /v1/auth/logout` | Emulator tests: ID token → session cookie → verified context | 3.1 | cc:done |
| 3.3 | [feature:security] Auth hook (replaces the fake auth plugin of 4.4): 401 (no/invalid cookie), 403 (inactive tenant, subdomain from `X-Forwarded-Host` ≠ claim), 503 `AUTH_UNAVAILABLE` fail-closed; `tenantId` from body/query/header ignored; map GetTenant rejection → 503 AUTH_UNAVAILABLE; tenant-not-found, tenant-record-invalid and inactive → 403; one tenant read per request (no cache yet; revisit with N requests × 2 replicas) | Tests for each status and for the injection attempt | 3.2 | cc:done |

## S4 — Suggestions & fallback domain (Epic E2) · agent: `typescript-pro`

| Task | Content | DoD | Depends | Status |
|---|---|---|---|---|
| 4.1 | Domain VOs: `Occasion`, `Relationship` (list + "Other" ≤ 40 chars), `Locale`, `GiftMessage`, `SuggestionSet` (2–3 items, max length) | VOs reject invalid values (tests) | 1.2 | cc:done |
| 4.2 | `FallbackProvider` port inside `suggestions` (no separate module) with default templates in code | Tests: every occasion/relationship/locale has a fallback | 4.1 | cc:done |
| 4.5 | Firestore adapter for tenant fallback templates (tenant templates first, code defaults second) | Contract test fake × emulator | 4.2, 2.3 | cc:done |
| 4.3 | `SuggestMessages` use case with ports `MessageGenerator`, `SuggestionCache`, `SuggestionHistoryRepository`, `UsageQuota`; `source: llm \| cache \| fallback` | Use case tests with fakes for every source path | 4.1, 4.2 | cc:done |
| 4.6 | Single-flight per replica in `SuggestMessages` (design #16a): concurrent identical requests (same cache key) share one generation; followers consume no quota/tokens and answer `source: "cache"` (or `"fallback"`); `regenerate` excluded; entry removed when settled | Fake tests: N concurrent misses → 1 generator call, 1 quota unit; different keys run in parallel; leader failure → all get fallback; next request after settle generates again | 4.3 | cc:done |
| 4.4 | HTTP adapter `POST /v1/suggestions`: zod schema, mapper, error envelope `{ requestId, error: { code, message } }`, body size limit; tested with a fake auth plugin injecting `TenantContext` | `inject()` tests: 200, 400 `VALIDATION_ERROR`; no stack in errors | 4.3 | cc:done |

## S5 — Gemini adapter (Epic E2) · agent: `llm-architect`

| Task | Content | DoD | Depends | Status |
|---|---|---|---|---|
| 5.1 | Prompt builder: brand voice + tone + locale, user fields delimited as data (prompt-injection defence), `promptVersion`; brandVoice/name are tenant data: delimit as data, use non-quote delimiters (a brandVoice may end in quotes) | Snapshot + injection tests | 4.3 | cc:done |
| 5.2 | `GeminiMessageGenerator` (`@google/genai`, Flash via `GEMINI_MODEL`): `responseSchema` + zod re-validation, `safetySettings`, `maxOutputTokens`, error mapping (transient vs permanent), token usage | Mocked SDK tests for every row of the Gemini error table; port contract test | 5.1 | cc:done |
| 5.3 | `LLM_PROVIDER` swap point in the composition root (documented; Gemini only implementation) | Test: unknown provider fails fast at boot | 5.2 | cc:done |

## S6 — Resilience, Redis, history, logs (Epic E3) · agent: `backend-developer`, reviewed by `sre-engineer`

| Task | Content | DoD | Depends | Status |
|---|---|---|---|---|
| 6.1 | cockatiel policy inside `suggestions/adapters/out/gemini`: overall 10 s deadline outermost, `CountBreaker` (50 %, 20, min 10, 30 s; `handleWhen` excludes `BulkheadRejectedError`, SAFETY, schema errors; Gemini 401/403 count), `bulkhead(10, 20)`, `retry` (2, `ExponentialBackoff` + `fullJitterGenerator`, base 200 ms, cap 2 s; `Retry-After` honoured only if it fits the remaining deadline), `timeout(4s, Cooperative)` with `AbortSignal` passed to the SDK. Per-attempt timeout is owned by cockatiel `timeout(Cooperative)` passing the `AbortSignal`; the adapter's own deadline stays as a backstop and must be ≥ the cockatiel one; use `countsTowardBreaker` for `handleWhen` and `retryAfterMs` for Retry-After | Fake-timer tests: backoff bounds, deadline, Retry-After, breaker transitions, 11th call queues, overflow → fallback | 5.2 | cc:done |
| 6.2 | Redis adapters: `RedisSuggestionCache` (TTL 1 h, key `sugg:{tenantId}:{promptVersion}:{configVersion}:{hash}`, regenerate bypass, fallback never cached) and `RedisUsageQuota` (counts only real LLM calls); fail-open when Redis is down | Testcontainers Redis tests; Redis down → suggestions still served | 4.3 | cc:done |
| 6.3 | [feature:security] Rate limit `@fastify/rate-limit` + Redis store: per IP in `onRequest`; 60/min per tenant + 10/min per user in `preHandler` after auth; `skipOnError: true`; 429 `RATE_LIMITED` / `QUOTA_EXCEEDED` with `Retry-After`; rate-limit `/v1/auth/*` too (each call hits Firebase Auth) | Tests hit both limits | 6.2, 3.3 | cc:done |
| 6.4 | `FirestoreSuggestionHistoryRepository` (tokens, latency, promptVersion, userId); history failure logged, not fatal; structured metric logs (`fallback_total{reason}`, `circuit_state`, ...) | Emulator test; failure-path test | 4.3, 2.2 | cc:done |
| 6.5 | [feature:security] `GET /health/ready` = process state only (booted, not shutting down; dependency status in the body), graceful shutdown on SIGTERM, `@fastify/helmet`; no CORS (browser never calls the API) | Tests: ready stays 200 with Redis down; 503 during shutdown | 6.2 | cc:done |
| 6.7 | Distributed lock (design #16b): `GenerationLock` port in `suggestions/application` + `RedisGenerationLock` (`SET NX PX` with token, TTL = 10 s deadline, release by Lua compare-and-delete); lock wraps the single-flight leader's whole miss path (acquired **before** the cache re-read and quota consumption, so losers never consume quota); losers poll the cache up to ~3 s then generate anyway (accepted: generations slower than that may repeat across replicas); Redis down → no lock (fail-open) | Use case tests with fakes (winner/loser/timeout/lock error) + Testcontainers Redis: 2 use case instances, same key → 1 generator call | 6.2, 4.6 | cc:done |
| 6.6 | Composition root `main.ts`: real adapters + cockatiel + `LLM_PROVIDER`; `DisabledMessageGenerator` when no Gemini key; **one `SuggestMessages` instance per process** (single-flight state lives in it); register authPlugin before every route module; app-level test: a protected route without a session → 401; a route registered after a sibling plugin is still protected; register `rateLimitPlugin` BEFORE `authPlugin`; enable `trustProxy` and have the BFF forward the client IP (X-Forwarded-For); **pass the SAME Redis client to cache, quota, lock and rate limit** (the lock release is ordered after the cache write only on one connection); build `SuggestMessages` with `lock: new RedisGenerationLock(redis)` | `inject()` end-to-end test (emulators + Redis + mocked Gemini); no key → `source: "fallback"`; 2 concurrent identical `inject()` requests → 1 generator call | 6.1, 6.2, 6.3, 6.4, 6.5, 6.7, 3.3, 4.5, 5.3 | cc:done |

## S7 — Docker, Traefik & replicas (Epic E3) · agent: `docker-expert`

| Task | Content | DoD | Depends | Status |
|---|---|---|---|---|
| 7.1 | [skip:tdd] Multi-stage Dockerfiles for api and firebase-emulators (Java inside the image) | Images build; non-root user | 6.6 | cc:done |
| 7.2 | `docker-compose.yml`: redis, emulators, api (`deploy.replicas: 2`, `stop_grace_period` >= SHUTDOWN_DRAIN_MS + SHUTDOWN_TIMEOUT_MS + 1 s), traefik (timeouts coherent with the 10 s deadline); healthchecks; API not published to the host; emulator ports not published to the host (internal network only, or 127.0.0.1); Traefik must preserve the BFF's X-Forwarded-Host (forwardedHeaders.trustedIPs for the internal network) or every protected request is 403; e2e check; TRUST_PROXY matches the internal network | Smoke script: responses alternate `replicaId`; stopping one replica keeps the app answering | 7.1 | cc:done |
| 7.3 | [skip:tdd] Multi-stage Dockerfile for web + `web` service in compose; decide the edge in front of `web` (with a proxy that overwrites X-Forwarded-For set `TRUSTED_PROXY_HOPS=1`, else 0 = shared per-IP bucket), Traefik `trustedIPs` must not include the Docker host gateway, Host allowlist by base domain, slow-upload read timeout at the edge (from 9.2 review) | `docker compose up` serves `acme.localhost:3000` | 7.2, 9.1 | cc:done |

## S8 — Backend test suite (Epic E3) · agent: `test-automator`

| Task | Content | DoD | Depends | Status |
|---|---|---|---|---|
| 8.1 | [feature:security] Tenant isolation: `acme` never reads `globex` history/config/templates; cache key per tenant | Emulator tests green | 6.4 | cc:done |
| 8.2 | Stateless proof: rate limit/quota shared by 2 API instances (same Redis); session created on one accepted by the other | Tests green | 6.3 | cc:done |
| 8.3 | Coverage audit vs plan section 12; error responses never leak stack/provider message | Gap list empty or turned into tests | 8.1, 8.2 | cc:done |

## S9 — Frontend (Epic E4) · agent: `nextjs-developer` (+ `react-specialist`)

| Task | Content | DoD | Depends | Status |
|---|---|---|---|---|
| 9.1 | Next.js App Router, feature-based structure (`app/`, `features/`, `shared/`), `shared/lib/api-client`, CSP | Build + lint + typecheck green; depcruise rules with fixtures: `features/*/components` never import `hooks/` or `api.ts`; `app/` (outside `app/api`) imports features only via `index.ts` | 1.1 | cc:done |
| 9.2 | [feature:security] BFF Route Handlers: `api/auth/session`, `api/auth/logout`, `api/suggestions`; host-only httpOnly SameSite=Lax cookie, `Secure` by env; `Origin` check; forwards `X-Forwarded-Host`; 15 s timeout + friendly error; BFF clears its cookie on logout whatever the API answers; handles 401 `RECENT_SIGN_IN_REQUIRED`; BFF overwrites (not appends) X-Forwarded-For with the browser's IP | Route handler tests (API mocked); depcruise rule with fixture: the server API client is importable only from `web/src/app/api/**` (+ `import 'server-only'`) | 9.1, 3.2 | cc:done |
| 9.3 | [feature:a11y] `auth` feature: login per subdomain with Firebase client SDK (emulator), container hook + presentational form | Component + hook tests | 9.2 | cc:done |
| 9.4 | [feature:a11y] `suggestions` feature: form (lists + Other, locale), list, loading/success/error, Regenerate, copy, fallback notice; works at 375 px | Component + hook tests; manual check at 375 px | 9.2 | cc:done |

## S10 — Frontend tests, E2E & accessibility (Epic E4) · agents: `test-automator`, `accessibility-tester`

| Task | Content | DoD | Depends | Status |
|---|---|---|---|---|
| 10.1 | Playwright E2E: `acme` and `globex` end to end (different voices), fallback without Gemini key, mobile viewport | E2E green against compose | 9.4, 7.2 | cc:cut |
| 10.2 | [feature:a11y] Accessibility audit (axe + keyboard) and fixes | No serious/critical axe violations | 9.4 | cc:cut |

## S11 — Feedback 👍/👎 (Epic E4, low priority) · agents: `backend-developer`, `nextjs-developer`

| Task | Content | DoD | Depends | Status |
|---|---|---|---|---|
| 11.1 | `feedback` module: `POST /v1/suggestions/{requestId}/feedback` (`suggestionId`, `rating`), stored in `tenants/{tenantId}/feedback`, 204; `requestId` must exist in the caller's tenant | Use case + emulator + isolation tests | 6.4 | cc:cut |
| 11.2 | [feature:a11y] Thumbs up/down in the suggestion list via BFF | Component test + E2E step | 11.1, 9.4 | cc:cut |

## S12 — CI & final review (Epic E5) · agent: `devops-engineer`; review `code-reviewer` + `security-auditor`

| Task | Content | DoD | Depends | Status |
|---|---|---|---|---|
| 12.1 | [skip:tdd] GitHub Actions: lint, typecheck, test, depcruise, `npm audit`, gitleaks, Docker build + Trivy, E2E; CI needs a JDK 21 for the emulators; `firebase-tools` (dev-only, npm audit: `tar` high) never in runtime images | CI green on main | 8.3, 10.1 | cc:cut |
| 12.3 | [skip:tdd] Independent CI/CD per app (design #17): Turborepo for `--affected` and `turbo prune --docker`; workflows `api.yml` and `web.yml`, each running only when its app is affected; own image per app tagged `<app>-<sha>`; the backend exports the `/v1` contract as an OpenAPI file (`backend/openapi.json`, generated and checked in CI) which is an **input of both** apps' affected detection, so a contract change runs the BFF contract test too; no shared code package between `web` and `backend`; **replaces the single 12.1 workflow**; E2E (needs both apps) runs in a third workflow `e2e.yml` triggered when either app is affected. Publishing images / real deploy → **needs authorization** | A change only in `web/` runs only `web.yml` (and vice versa); a lockfile change touching only one workspace triggers only that app; root config change triggers both CI but each CD only if its build hash changed | 12.1 | cc:cut |
| 12.2 | Final review of the whole repo; fixes | No critical/high findings open | 12.1, 12.3 | cc:cut |

## S13 — Docs & delivery (Epic E5) · agent: `technical-writer`; diagrams with archify

| Task | Content | DoD | Depends | Status |
|---|---|---|---|---|
| 13.1 | [skip:tdd] archify diagrams in `docs/diagramas/`: architecture, hexagon per module, suggestion and login sequences, Firestore ERD, breaker states | Diagrams validated by archify | 9.4, 7.3 | cc:cut |
| 13.2 | [skip:tdd] README in English (plan section 13) incl. "How we work (AI-first workflow)"; "How I used AI" left for the author; **architecture as built** (Mermaid diagram: browser → Next.js BFF → Traefik → 2 API replicas → Firestore/Auth emulators, Redis, Gemini; modules/hexagon; login and suggestion flows); **screenshot and GIF of the app working** (login on acme, suggestions, fallback, globex with a different voice, 375 px) captured from the running compose stack into `docs/media/`; link to the GitHub board (https://github.com/users/carlosbandelli/projects/6) (Playwright run from the scratchpad, not a project dependency; GIF assembled with Pillow) | README followed from scratch works, no Firebase account; images render on GitHub | 9.4, 7.3 | cc:done |
| 13.3 | [skip:tdd] Fork `smash-gift/fullstack-dev-test`, branch `solution/fullstack-test`, open PR — **authorized by the user (2026-12-11, reconfirmed 2026-12-12)** | PR open | 13.2 | cc:done |

## Pre-approval (事前確認)

- Item: external-send — `git push` to `origin` after each task. Reason: per-task commit + push (CLAUDE.md). Scope: all tasks.
- Item: external-send — `gh issue` / `gh project` / `gh api` to create and move board cards. Reason: Scrum board. Scope: S0 and every task.
- Item: external-send — fork `smash-gift/fullstack-dev-test` + `gh pr create`. Reason: delivery. Scope: 13.3 — **ask the owner first**.
- Item: secret-read — none planned; `GEMINI_API_KEY` stays in `.env` and is never read by Claude.

## Safety order

If time runs short, Stories S1, S4, S5, S6 (without Redis) and S9 (without login) already satisfy every mandatory
requirement of the test; Firebase, replicas and feedback come after.
