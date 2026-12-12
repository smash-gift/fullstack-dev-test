# Backend test coverage audit (task 8.3)

Source: plan section 12 (`docs/plano-teste-smash.md`) and the testable rules in the design refinements
(`docs/superpowers/specs/2026-12-10-smash-gift-messages-design.md`). Paths are relative to `backend/src/`
unless noted. Status: OK = proven; ADDED = test written by this audit; DEFERRED = frontend/E2E.

## Section 12: flow and fallback

| Requirement | Test | Status |
| --- | --- | --- |
| Happy path: `source: "llm"`, 2-3 items | `app.int.test.ts:128`, `app.int.test.ts:201`, `modules/suggestions/adapters/out/gemini/gemini-message-generator.test.ts:129` | OK |
| Timeout, 429, 503 retry (3 attempts) then fallback | `.../gemini/resilient-message-generator.test.ts:118`, `.../application/suggest-messages.test.ts:157`, chain: `app.int.test.ts` "provider 429/503 ends as a 200 fallback" | OK, chain ADDED |
| Invalid JSON, SAFETY, 400/401/403: fallback without retry | `.../gemini/gemini-message-generator.test.ts:402` (error table), `resilient-message-generator.test.ts:135`, chain: `app.int.test.ts` (7 provider rows, attempt counts asserted) | OK, chain ADDED |
| Cache: `source: "cache"` | `suggest-messages.test.ts:70`, `app.int.test.ts:128,141`, `stateless.int.test.ts:283` | OK |
| Cache key separate per tenant (+ promptVersion, configVersion, locale, labels) | `suggest-messages.test.ts:359`, `.../redis/cache-key.test.ts:14`, `.../redis/redis-suggestion-cache.int.test.ts`, `tenant-isolation.int.test.ts:458`, shared contract `.../redis/suggestion-cache.contract.ts` (run on FakeCache and Redis) | OK, contract ADDED |
| Error never contains stack or provider message | `error-leakage.test.ts` (41 cases: 400, 401, 403, 404, 413, 415, 429, 500, 503, health 503) | ADDED |

## Section 12: isolation and authentication

| Requirement | Test | Status |
| --- | --- | --- |
| acme never reads globex history, config, templates | `tenant-isolation.int.test.ts:341,376,408` | OK |
| `tenantId` in body/header ignored, only the claim counts | `tenant-isolation.int.test.ts:322`, `modules/identity/adapters/in/http/auth-plugin.test.ts` | OK |
| No cookie / invalid cookie: 401 | `app-wiring.test.ts:62,92`, `error-leakage.test.ts` (401 group), `auth-session.int.test.ts:92` | OK |
| Subdomain differs from claim: 403; inactive tenant: 403 | `tenant-isolation.int.test.ts:300,312`, `auth-session.int.test.ts:159`, `error-leakage.test.ts` (403 group) | OK |
| `firestore.rules` deny direct browser access | `firebase/firestore.rules.int.test.ts:60` (repo root) | OK |
| No adapter touches a collection outside `tenants/{tenantId}` (test + lint) | `modules/shared/platform/firestore/tenant-scoped-repository.int.test.ts:61`, lint rule tests `tools/tenant-isolation-lint.test.ts:61` | OK |

## Section 12: stateless and replicas

| Requirement | Test | Status |
| --- | --- | --- |
| Rate limit and quota shared by 2 instances (same Redis) | `stateless.int.test.ts:199,231,256`, `app.int.test.ts:182`, `modules/shared/platform/http/rate-limit-plugin.int.test.ts:116`, `.../redis/redis-usage-quota.int.test.ts:58` | OK |
| Session created on one instance accepted on the other | `stateless.int.test.ts:180` | OK |

## Section 12: resilience (fake clock and random)

| Requirement | Test | Status |
| --- | --- | --- |
| Backoff in [0, min(cap, base x 2^n)], stops at the deadline, honours `Retry-After` | `resilient-message-generator.test.ts:173,216,281,337` | OK |
| Breaker closed, open, half-open, closed/open | `resilient-message-generator.test.ts:428,437,466,479` | OK |
| Bulkhead: 11th waits, beyond the queue falls back | `resilient-message-generator.test.ts:512,525` (+ `suggest-messages.test.ts:157` for the fallback) | OK |
| Redis down: suggestions continue without cache | `suggest-messages.test.ts:298,309`, `composition/redis-fail-open.int.test.ts:56,83`, `.../redis/redis-outage.int.test.ts:37,61` | OK |

## Section 12: domain and contracts

| Requirement | Test | Status |
| --- | --- | --- |
| Value objects reject invalid values | `modules/suggestions/domain/{occasion,relationship,locale,text,gift-message,suggestion-set}.test.ts`, `modules/shared/kernel/tenant-id.test.ts`, `modules/tenancy/domain/{tenant,brand-voice,value-objects}.test.ts` | OK |
| Port contract tests | MessageGenerator (`llm/message-generator.contract.ts`), FallbackProvider, TenantRepository, SuggestionCache (new); quota, lock and history are covered by real-adapter integration tests only (their fakes are not contract-run) | OK, residual risk below |

## Design refinements with testable rules

| Rule | Test | Status |
| --- | --- | --- |
| #1/#3 flow without Firebase; no Gemini key = disabled generator | `app.int.test.ts:153`, `composition/message-generator-factory.test.ts` | OK |
| #4 readiness reflects the process only | `app.test.ts:181,190` | OK |
| #5/#21 cooperative timeout, 10 s deadline, breaker filters | `resilient-message-generator.test.ts:281-560`, `gemini-message-generator.test.ts:477` | OK |
| #7/#22 rate limit order, scopes, fail-open | `app-wiring.test.ts:107`, `modules/identity/adapters/in/http/auth-rate-limit-order.test.ts`, `rate-limit-plugin.test.ts`, `resilient-rate-limit-store.test.ts` | OK |
| #9 fallback not cached | `suggest-messages.test.ts:157` | OK |
| #12 quota counts only real LLM calls | `suggest-messages.test.ts:70,157,225` | OK |
| #14 server-generated history ids; logs without query string | `modules/suggestions/adapters/in/http/suggestions-routes.test.ts`, `app.test.ts:114` | OK |
| #15 input contract (kinds, labels, locales) | domain tests above, `suggestions-routes.test.ts` | OK |
| #16/#24 single-flight and distributed lock | `suggest-messages.test.ts:411`, `suggest-messages-lock.test.ts`, `.../redis/redis-generation-lock.int.test.ts`, `stateless.int.test.ts:295` | OK |
| #18/#19 session and auth hook | `auth-session.int.test.ts`, `auth-plugin.test.ts`, `create-session.test.ts` | OK |
| #23 no CORS, helmet, shutdown | `app.test.ts:151-210`, `composition/shutdown.test.ts` | OK |

## Deferred

| Item | Task |
| --- | --- |
| Feedback endpoint validates `requestId` belongs to the tenant (#9) | S11 (feedback API) |
| BFF checks `Origin`, host-only cookie, forwards `X-Forwarded-Host` (#10) | S9 (frontend/BFF) |
| Timeout of the BFF above the API's 10 s (#6), frontend tests, E2E, 375 px | S9, S10 |
| CI path/affected filters per app (#17) | S12 |

## Residual risk (accepted)

- The fakes for quota, lock and history are not run against a shared contract with their real adapters;
  the real adapters have their own integration tests and the use-case tests assert the behaviour the
  fakes model. Promote to shared contracts if a fake/adapter drift ever shows up.
- Error leakage runs through `buildApp` with the real auth hook, routes, rate limit and error handler,
  with fake dependencies throwing sentinel text. A real Firestore/Redis/Gemini error object is not used;
  the handler never reads `message` of an unknown error, so the sentinel is a faithful stand-in.
