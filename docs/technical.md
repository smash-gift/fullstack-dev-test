# Technical details

Companion to the [README](../README.md). The README covers how to run the project, the architecture and the
main trade-offs; this page goes one level deeper. The full decision log is in the
[design spec](superpowers/specs/2026-12-10-smash-gift-messages-design.md) (in Portuguese).

## Contents

- [Architecture: modular monolith outside, hexagon inside](#architecture-modular-monolith-outside-hexagon-inside)
- [Persistence: why Firestore (and not Postgres or MongoDB)](#persistence-why-firestore-and-not-postgres-or-mongodb)
- [Prompt design](#prompt-design)
- [LLM failures and fallback](#llm-failures-and-fallback)
- [Rate limiting, quota, cache and cost](#rate-limiting-quota-cache-and-cost)
- [Security](#security)
- [Tests run on the development machine](#tests-run-on-the-development-machine)

## Architecture: modular monolith outside, hexagon inside

Two levels, two patterns.

**Outside: a modular monolith.** One Fastify process and one deploy, split into modules under
`backend/src/modules/`. A module uses another only through its `index.ts` (its public API); dependency-cruiser
rules and an architecture test enforce it.

| Folder | Role |
| --- | --- |
| `suggestions/` | The main use case: generate messages, with cache, quota, single-flight and fallback |
| `identity/` | Sessions and authentication (Firebase Auth) |
| `tenancy/` | The tenant: brand voice, monthly quota, status |
| `health/` | Liveness and readiness |
| `shared/kernel/` | Types every module shares (`TenantId`, `Result`, `TenantContext`); not a business module |
| `shared/platform/` | Technical base (config, logger, error envelope, Admin SDK, `TenantScopedRepository`) |

`backend/src/composition/` is the composition root: the only place that knows every adapter and wires them.

**Inside each module: a hexagon (ports and adapters).** In `suggestions/`:

| Folder | Hexagon role |
| --- | --- |
| `domain/` | Centre: pure rules and value objects (`Occasion`, `Relationship`, `Locale`, `GiftMessage`, `SuggestionSet`), no libraries |
| `application/` | Centre: the `SuggestMessages` use case |
| `application/ports/` | What the centre needs, as interfaces: `MessageGenerator`, `SuggestionCache`, `UsageQuota`, `GenerationLock`, `FallbackProvider`, `SuggestionHistoryRepository` |
| `adapters/in/http/` | Driving side: the `POST /v1/suggestions` route calls the use case |
| `adapters/out/{gemini,llm,redis,firestore,default-fallback,observability}` | Driven side: concrete implementations of the ports |

Dependencies point inwards only (`adapters -> application -> domain`); the centre never imports Gemini, Redis or
Firestore. Not every module needs the full hexagon: `health` has no domain, `identity` uses the kernel types, and
`shared` is the common base, not a hexagon. The project names the sides `adapters/in` and `adapters/out`
(instead of `interface` and `infrastructure`) to make the hexagon explicit; the dependency rule is the same.

What the hexagon buys here, in practice:

- **Fast tests without infrastructure.** The use case is tested with in-memory fakes of its ports, so the unit
  suite needs no Redis, Firestore or Gemini.
- **A swappable LLM, already used.** `SuggestMessages` only knows the `MessageGenerator` port. Implementations
  today: the Gemini adapter, a disabled generator (no key: straight to fallback), and `ResilientMessageGenerator`,
  which wraps any generator with deadline, bulkhead, breaker, retry and timeout. Adding OpenAI means a new
  adapter under `adapters/out/` plus a value in `LLM_PROVIDER` (`composition/message-generator-factory.ts`); the
  use case, resilience, zod validation and the contract test do not change.
- **A swappable store, possible but not done.** History goes through `SuggestionHistoryRepository`; moving it to
  Postgres means a new adapter wired in the composition root.

The web app is deliberately **not** hexagonal: it is feature-based (`features/auth`, `features/suggestions`) with
Container/Presentational components (hooks hold the logic, components only render), and the BFF lives in the
`app/api/*` route handlers.

## Persistence: why Firestore (and not Postgres or MongoDB)

Firestore runs in the Firebase emulator (`demo-smash` project), one path per tenant: `tenants/{tenantId}/...`
(`config`, `fallbackTemplates`, `suggestionRequests`).

Why it was chosen:

- **What it solves in this project:** every request already knows its tenant from the verified Auth claim, and
  that id becomes the root of every path, so tenant isolation is structural, not a filter someone can forget.
- **The access pattern is key-value per tenant.** The API reads one tenant's config and templates and appends a
  history entry. There are no joins and no relational reports, so SQL's strengths would go unused.
- **It fits stateless replicas.** Firestore is serverless and has no connection pool to size. Postgres would need
  connections per replica and, at many replicas, a pooler such as PgBouncer in front.
- **Tenant isolation by path.** Every query starts at `tenants/{tenantId}`. With Postgres the same guarantee
  needs Row Level Security or a `tenant_id` filter on every query. Here a single class,
  `TenantScopedRepository`, is the only code allowed to touch the raw Firestore API (enforced by a lint rule and
  tests), because the Admin SDK bypasses Security Rules.
- **Runs locally with no account.** The emulator covers Firestore and Auth, so the test runs from a clean clone.
- **MongoDB** would give the same document model, but with no Auth integration and no
  emulator in the same suite, and no gain for this access pattern.

Does it scale? Yes: Firestore scales horizontally and is fully managed, as long as two documented limits are
respected:

- **About one sustained write per second per document.** That is why the hot counters (monthly quota, rate
  limits) and the cache live in **Redis**, not in Firestore. Firestore only holds data that is read often and
  written rarely (config, templates) plus one append per request (history).
- **The 500/50/5 rule:** start a new collection at up to 500 writes per second and grow by at most 50% every 5
  minutes. History documents use a server-generated id, not a sequential one, so writes spread across the key
  range instead of hitting one hotspot.

When Postgres would be the better choice: relational reporting, billing, or transactions over many rows. For
analytics on top of Firestore the usual path is the BigQuery export.

## Prompt design

Source: [`backend/src/modules/suggestions/adapters/out/llm/prompt-builder.ts`](../backend/src/modules/suggestions/adapters/out/llm/prompt-builder.ts)
and the Gemini adapter next to it.

- **Provider-neutral and pure.** The prompt builder has no SDK and no I/O, so it is snapshot-tested on its own.
  The Gemini adapter only maps it onto the `@google/genai` call.
- **Fixed system instruction.** Nothing tenant- or user-provided goes into it. It asks for exactly the domain's
  number of distinct messages, a target length below the hard limit (models overshoot stated limits), a single
  line each, the requested language, the tenant's brand voice and tone, and no placeholders or signatures.
- **Untrusted data in one fenced block.** Occasion, relationship, free-text labels and brand voice travel as one
  JSON object inside `<request_data>` ... `</request_data>`. `JSON.stringify` escapes quotes and line breaks,
  and `<`/`>` are emitted as `\uXXXX`, so a value cannot close the block, start a fake instruction line or fake
  an answer. The instruction tells the model that everything in the block is data and to ignore any
  instructions inside it.
- **Structured output.** `responseMimeType: application/json` with a response schema whose `minItems`,
  `maxItems` and `maxLength` come from the domain, then the answer is validated again with **zod** and the domain
  value objects. Anything invalid is treated as a failure, never shown.
- **Versioned.** `PROMPT_VERSION` is part of the cache key, so changing the prompt never serves answers cached
  for the old one. Fingerprint tests pin each locale's prompt per version.
- **Model parameters:** `gemini-2.5-flash` (configurable with `GEMINI_MODEL`), `thinkingBudget: 0`,
  `maxOutputTokens: 1024`, `temperature: 0.9` (variety between Regenerate calls).
- **Input hygiene before the prompt:** the "Other" labels are limited to 40 code points after NFKC
  normalisation, and control, bidi, zero-width, tag and private-use characters and the delimiters
  `< > { }`, backtick and `"""` are rejected (same rules in the web form and the API, with a drift test).

## LLM failures and fallback

Source: [`resilient-message-generator.ts`](../backend/src/modules/suggestions/adapters/out/gemini/resilient-message-generator.ts)
(cockatiel).

Policy chain, outermost first:

```
deadline 10 s -> bulkhead (10 concurrent, queue 20) -> circuit breaker -> retry (2) -> timeout 4 s per attempt -> Gemini
```

- **Deadline outermost:** it also bounds time spent queued in the bulkhead and in retries. The whole request
  answers within about 10 s.
- **Retry** with exponential backoff and full jitter, only for transient failures (timeouts, 429, 5xx),
  honouring the provider's retry hint when it fits in the remaining budget.
- **Circuit breaker:** opens when at least 50% of the last 20 calls fail (minimum 10 calls), half-opens after
  30 s. While open, requests go straight to the fallback without calling Gemini.
- **Bulkhead** outside the breaker, so a local overload never counts as a provider failure.
- **Fallback:** when generation fails for any reason (no key, timeout, 5xx, invalid output, breaker open, budget
  nearly spent), the API answers **HTTP 200** with the tenant's own pre-written templates from Firestore (code
  defaults if the tenant has none) and `"source": "fallback"`. The quota unit taken for the request is given
  back. The UI shows an honest notice that these are pre-written suggestions.
- **Observed live** while preparing the README media: Gemini answered `503 unavailable` for a short period. The
  app served fallback suggestions, and a few seconds later generation recovered on its own (`source: llm`).

## Rate limiting, quota, cache and cost

- **Rate limits** (Redis): 120 requests/min per IP and 20/min on `/v1/auth/*` at the HTTP layer; 60/min per
  tenant and 10/min per user on suggestions. Answers `429` with `Retry-After`.
- **Monthly quota per tenant** (Redis counter, `QUOTA_EXCEEDED` when used up). Seeded at 50 for `acme` and 20
  for `globex`.
- **Cache-aside** (Redis, TTL 1 h), key = tenant + prompt version + tenant config version + request. A cache
  hit costs no model call and no quota. "Regenerate" skips the cache on purpose.
- **Stampede protection:** single-flight per replica plus a Redis lock across replicas (`SET NX PX`, token,
  compare-and-delete release), so N identical concurrent requests make one model call and spend one quota unit.
- Production cost ideas are in the README section
  [Cost and caching](../README.md#cost-and-caching).

## Security

- **The Gemini key and the API URL never reach the browser.** The browser only calls its own origin (`/api/*`
  route handlers in Next.js, the BFF); the BFF calls the API on the internal network. CSP `connect-src` allows
  only the page's origin and the Auth emulator (local build) or the Firebase Auth endpoints.
- **Session:** Firebase ID token (fresh sign-in, at most 5 min old) exchanged for a session cookie stored by the
  BFF as `__Host-session`: httpOnly, Secure, SameSite=Lax, host-only (one session per tenant subdomain).
  Revocation is checked on every API request; logout revokes the user's sessions.
- **CSRF:** exact `Origin` check on every BFF POST (a sibling tenant subdomain is same-site, so SameSite alone
  is not enough).
- **Tenant isolation:** the tenant comes only from the verified `tenantId` claim; the subdomain must agree,
  already at session creation (403 otherwise). Data access is tenant-scoped by construction and tested
  end to end (a `globex` session on the `acme` host gets 403).
- **Errors never leak internals:** fixed messages per error code in the API and the BFF, no stack traces, no
  provider text; the UI picks its copy by code and never renders a server message.
- **Headers to the API are rebuilt from scratch** in the BFF; `X-Forwarded-For` is ignored unless
  `TRUSTED_PROXY_HOPS` says a trusted proxy is in front (otherwise a client could choose its own IP).
- **Containers:** non-root images, only the web app (`127.0.0.1:3000`) and the Auth emulator
  (`127.0.0.1:9099`, needed for the browser sign-in in this local demo) are published, both on loopback.
- **Secrets** only in `.env` (gitignored); gitleaks config in the repo.

## Tests run on the development machine

Run on 2026-12-12 on Windows 11 with Node v24.14.0 and Docker 29.7.2 (Docker Desktop), from the repository root.

| Command | What it covers | Result |
| --- | --- | --- |
| `npm run check` | ESLint, TypeScript (backend and web), unit tests, dependency rules, Prettier | 93 test files, 1392 tests passed; no dependency violations |
| `npm run test:integration` | Firestore and Auth emulators, Redis in Testcontainers: auth sessions, tenant isolation, stateless replicas, history, quota, cache, security rules | 17 test files, 174 tests passed. One earlier run had a single flaky failure (an unexpected `429` from a per-minute rate limit window); the immediate re-run passed |
| `node scripts/smoke-web.mjs` | Real stack: login page and CSP, session cookie flags, authorised suggestions call, cross-tenant 403 | all checks passed |
| Browser run (Playwright, Chromium) | Login on `acme` and `globex`, suggestions from Gemini, Regenerate, 375 px layout with no horizontal scroll | passed; produced the README GIF and screenshots |

Unit tests include architecture tests (dependency-cruiser rules with fixtures that must fail), a tenant-isolation
lint rule test, prompt fingerprint tests, error-leakage tests and a drift test between the web form lists and the
backend domain lists.
