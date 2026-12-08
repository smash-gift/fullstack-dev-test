# AI Gift Card Message Suggester

Pick or type an **occasion** and a **relationship**, and get 2–3 short gift card messages written by an LLM. When the LLM fails, you still get messages, never an error stack.

- [Original test statement](docs/test-statement.md)
- [SPEC.md](SPEC.md): every product and architecture decision

## 1. Overview

![Choosing Birthday and Friend and receiving suggestions](docs/assets/main-flow.gif)

- **Frontend:** Next.js (App Router), React, Tailwind CSS, shadcn/ui. Chips plus free text, inline validation, loading, success, fallback and error states, usable at 375 px.
- **Backend:** a separate Express service in TypeScript, hexagonal, calling Google Gemini.
- **Redis:** per-IP rate limiting and a message pool that caps LLM cost.
- **Shared contract:** Zod schemas used by both sides.

## 2. How to run

You need Docker with Compose.

```bash
cp .env.example .env        # fill GEMINI_API_KEY (optional)
docker compose up --build   # app on http://localhost:3000, tests run once
```

Open **http://localhost:3000**. It is the only published port; the backend and Redis stay on the internal network. If port 3000 is taken, set `WEB_PORT`.

| Command | What it does |
| --- | --- |
| `docker compose up web` | Runs the app without the tests |
| `docker compose run --rm tests` | Typecheck, lint, unit, integration and component tests |
| `docker compose --profile e2e up --build --abort-on-container-exit e2e` | Playwright end-to-end tests |

**Without an API key** the app starts normally, the backend logs a warning, and every request is answered with curated fallback messages (for example "Popular messages for birthdays").

**Configuration.** Only `GEMINI_API_KEY` needs a value; the other variables and their defaults are listed in [.env.example](.env.example). Both services validate their configuration at startup: the web service refuses to start if `API_BASE_URL` is invalid. `.env` and `.env.*` files are gitignored, except `.env.example`.

### Local development (apps outside Docker)

Requires Node.js 24 (`.nvmrc`) and a Redis. The easiest Redis is the Compose one:

```bash
npm install
docker compose -f compose.yaml -f compose.dev.yaml up -d redis   # publishes 6379 (override: REDIS_DEV_PORT)

# terminal 1: backend on :4000 (it does not read .env, so export GEMINI_API_KEY if you have one)
REDIS_URL=redis://localhost:6379 npm run dev:backend

# terminal 2: web on http://localhost:3000
API_BASE_URL=http://localhost:4000 npm run dev:web
```

Checks on the host:

```bash
npm run typecheck && npm run lint
REDIS_URL=redis://localhost:6379 npm test   # without REDIS_URL the Redis integration tests are skipped
```

End-to-end tests on the host:

```bash
npx playwright install chromium
docker compose -f compose.yaml -f compose.dev.yaml up -d --build web-e2e web-nokey
npm run test:e2e
```

## 3. Architecture

```mermaid
flowchart LR
  B[Browser] -->|POST /api/suggestions| N[Next.js Route Handler]
  N -->|POST /suggestions<br/>private network| E[Express API]
  E -->|rate limit and message pool| R[(Redis)]
  E -->|structured output| G[Gemini API]
  E -.->|on LLM failure| F[Curated fallback catalog]
```

### Backend (hexagonal)

Dependencies point inward: `domain/` and `application/` never import Express, `@google/genai` or Redis.

| Layer (`backend/src/`) | Contents |
| --- | --- |
| `domain/` | Types, message rules, fallback catalog, `LlmFailure` union |
| `application/` | Use case (pool → LLM → filter → fallback), call policy (retry, timeouts), ports |
| `adapters/inbound/http/` | Express app factory, validation, request id, rate limit, error mapping, `/health` |
| `adapters/outbound/` | Gemini, Redis (pool and rate-limit store), JSON logger, fake LLM for tests |
| `config/`, `main.ts` | Validated environment and the composition root (manual dependency injection) |

Expected failures are `Result` values that the use case handles exhaustively. Exceptions are bugs and become a generic 500.

### Frontend

| Layer (`web/src/`) | Responsibility |
| --- | --- |
| `app/` | Server Component page and the Route Handler |
| `features/suggestions/components/` | Presentation only; no `fetch`, no URLs |
| `features/suggestions/hooks/` | Form state and the request state machine (`useReducer` + `AbortController`) |
| `features/suggestions/model/` | States, reducer, and presenters (category → title, error code → copy) |
| `lib/api/` | Browser client for `/api/suggestions`, parsed with the shared contract |
| `server/` | `server-only` backend client and environment |

### Repository layout

npm workspaces, without Turborepo or Nx.

```
contracts/   @gift/contracts: request, response and error schemas shared by both sides
backend/     Express service
web/         Next.js app and Playwright tests (web/e2e/)
scripts/     manual latency check against the live Gemini API
docs/        test statement, evidence GIF, AI prompts
compose.yaml, compose.dev.yaml, tests.Dockerfile
```

## 4. API contract

The browser calls `POST /api/suggestions` on Next, which forwards to `POST /suggestions` on the backend and returns its status and body unchanged.

```json
{ "occasion": "Birthday", "relationship": "Friend", "regenerate": false }
```

`occasion` and `relationship` are required. They are normalized (trimmed, inner whitespace collapsed, curly apostrophes straightened) and must then have 2–50 characters: letters (accents allowed), digits, spaces and `' - & , .`. `regenerate` is optional.

**200**, from the LLM, the message pool or the fallback:

```jsonc
{
  "suggestions": ["…", "…", "…"],   // 2 or 3 strings
  "source": "llm",                  // or "fallback"
  "category": "birthday",           // only when source is "fallback"
  "requestId": "uuid"
}
```

`category` is one of `birthday`, `wedding`, `thank_you`, `graduation`, `new_baby`, `get_well`, `sympathy` or `general`.

**Errors** share one shape (`fields` only on `INVALID_INPUT`):

```json
{ "error": { "code": "INVALID_INPUT", "message": "…", "fields": ["occasion"] }, "requestId": "…" }
```

| Status | Code | When |
| --- | --- | --- |
| 400 | `INVALID_INPUT` | Invalid body or fields |
| 404 | `NOT_FOUND` | Unknown backend route |
| 429 | `RATE_LIMITED` | Our rate limit; sends `Retry-After` |
| 500 | `INTERNAL_ERROR` | Unexpected bug, never a stack trace |
| 503 | `UPSTREAM_UNAVAILABLE` | Produced by the Next Route Handler when the backend is unreachable |

**Headers:** `X-Request-Id` on every response, `X-Cache: HIT | MISS` on successful suggestions, and `RateLimit-*` on the suggestions route.

**Health:** `GET /health` (internal) returns 200 when the process is up and Redis answers `PING`, 503 otherwise. It never calls the LLM.

## 5. Decisions and trade-offs

### Model choice

The initial comparison was **Gemini 3.5 Flash-Lite vs GPT-6 Luna**. Gemini won on four points:

1. It has a free tier, so evaluators can run the app end to end at no cost; OpenAI has none.
2. It is in the same ecosystem as the company's Firebase/Google stack, with a clear path to Vertex AI in production.
3. Flash-Lite was Google's stable, recommended model for new projects.
4. Cost was negligible at test scale (~US$0.50 per 1,000 requests).

**Trade-off accepted:** GPT-6 Luna was about 4x cheaper and had a lower measured time to first token (Artificial Analysis), but needs a paid key. It stayed a fallback option on paper only: no OpenAI adapter was implemented, but thanks to the `LlmProvider` port, adding one is an adapter plus a configuration change.

**The default later moved to `gemini-3.6-flash`** after measuring availability with `scripts/latency-check.ts`:

| Model | Result |
| --- | --- |
| `gemini-3.5-flash-lite` | 4/10 ok, frequent 503s |
| `gemini-3.6-flash` | 10/10 ok, p50 1.6 s, 8/10 within 4 s, 29/30 messages pass the filter |
| `gemini-3.8-flash` | 400 on every call (config rejected) |

It costs more: about US$0.86 per 1,000 requests at promotional pricing until 2026-12-31 and US$1.73 from 2027-01-01, and it remains on the free tier. These are small samples from one day, not a benchmark. `LLM_MODEL` overrides the default.

### Structured output and prompt design

- **JSON Schema** generated from a Zod schema is sent to Gemini, with minimal thinking and 512 output tokens.
- **The output is still not trusted.** It is parsed and validated, then each message is filtered: 10–180 characters, at most 2 sentences, no placeholders or markup, no duplicates. Fewer than 2 survivors counts as a failure.
- **The [system prompt](backend/src/adapters/outbound/gemini/prompt.ts)** fixes length, tone per relationship, sincerity for sensitive occasions, three different approaches, and no invented details. It is versioned (`PROMPT_VERSION`).
- **Prompt injection:** user input is delimited by tags and declared to be data. Validation rejects `<` and `>`, and the adapter strips them again. This reduces the risk; it does not eliminate it.

### LLM failures

A failure is anything that does not yield at least 2 usable messages:

| Failure | Retry | Client gets |
| --- | --- | --- |
| Timeout | No | 200 fallback |
| Provider 429 | Once, only if it asks to wait ≤ 1 s | 200 fallback |
| Provider 5xx or network error | Once, after ~300 ms with jitter | 200 fallback |
| Missing or rejected key, bad request | No | 200 fallback, error log |
| Safety block, truncated or invalid output | No | 200 fallback |

**How the client is informed:** HTTP 200 with `source: "fallback"` and a `category`. The UI shows a neutral title such as "Popular messages for birthdays", with the same cards and actions, and never mentions errors.

**Why:** the user wants a message for a card, and a curated one still solves that. An error would be a dead end, and the cause is not something the user can act on. `source` keeps the response honest for API consumers, and the cause goes to structured logs, correlated by `requestId`. The cost of this choice is that an outage is invisible to users, so production needs fallback-rate alerts.

The fallback catalog is matched on English occasion aliases; anything else gets `general` messages, written to suit even a sad occasion.

**Timeouts:** 6 s per attempt, 8 s per backend request, 9 s from Next to the backend, 10 s in the browser. A cold connection to Gemini was measured at ~2.5 s, so idle connections are kept open for 30 s. Retrying on timeout was tried and reverted: 5 retries rescued none and only made fallbacks slower.

### BFF vs direct calls

The browser calls a Next.js Route Handler, not Express. The backend is not publicly exposed, there is no CORS to configure, the backend URL stays server-side and is read at runtime, and the LLM key lives only in the backend. The price is one extra hop and a second place that can fail (answered with 503 `UPSTREAM_UNAVAILABLE`).

### Rate limiting

- **Limit:** 10 requests per minute per client IP on `POST /suggestions` (`RATE_LIMIT_PER_MINUTE`). Pool hits count too.
- **When exceeded:** 429 with `Retry-After`; the LLM is not called and there is no fallback. The UI says "You're going a bit fast. Try again in {n} seconds."
- **Redis store:** counters survive restarts and are shared across instances.
- **Redis down:** requests pass and a warning is logged. Availability is preferred over strict limiting, so cost protection is lost during that window.
- **Client IP:** the BFF forwards the right-most `X-Forwarded-For` entry, and Express trusts only private-network proxies. See [known limitations](#known-limitations).

### Cost and caching: the message pool

**What:** a Redis Set per model, prompt version, occasion and relationship. While it holds fewer than 9 messages, requests call the LLM and add the results. Once full, 3 random members are served without calling the LLM (`X-Cache: HIT`). It expires 7 days after creation.

**Why not a plain response cache:** it would show the same 3 messages every time and make "Generate new ones" useless. The pool keeps variety while bounding the cost of a popular combination to a few calls per week.

**Trade-offs:**
- A full pool yields no new messages, even with `regenerate`, and a repeat can be shown.
- A weak message stays until the pool expires.
- Rare free-text combinations hardly benefit.
- There is no locking, so concurrent misses on a cold key may each call the LLM.

Fallback messages are never pooled, and a Redis error is treated as a miss.

### English only

UI, generated messages, fallback and docs are in English. Input in other languages is accepted and answered in English; fallback matching for it lands on `general`. Localization was left out to keep prompt, filters and catalog tight.

## 6. Testing

The LLM is never called by tests: they use port fakes, a fake provider or MSW.

| Area | Covers | Type |
| --- | --- | --- |
| Contracts | Valid and invalid requests | Unit |
| Pipeline | Valid output; off-schema JSON; filtered messages; fewer than 2 → fallback | Unit |
| Failure policy | Timeout, 429, 5xx, missing key, blocked → 200 fallback; retry rules; deadline; no technical detail | Unit (fake timers) |
| Fallback | Alias matching; unknown → `general`; whole catalog passes the message rules | Unit |
| Gemini adapter | HTTP errors and timeout map to the right failure | Unit (MSW) |
| HTTP edge | Validation, error mapping, headers, `/health` | Supertest on `createApp` |
| Rate limit | 11th call → 429 without an LLM call; store error passes | Unit and Redis integration |
| Message pool | Grows to 9; full → no LLM call; fallback never stored; Redis down | Unit and Redis integration |
| Route Handler | Passes status and body through; backend down → 503; forwards the IP | Unit (MSW) |
| Page | Chips, validation, loading, success, fallback, errors, regenerate | Testing Library (jsdom, MSW) |
| Main flow | Birthday + Friend, no-key fallback, inline validation, axe; desktop and mobile | Playwright |

The Compose end-to-end profile passes (8/8: 4 scenarios on desktop and mobile). It runs against its own stacks, one with the fake provider and one without a key, so a real key is never used by Playwright:

```bash
docker compose --profile e2e up --build --abort-on-container-exit e2e
```

## 7. Production improvements

Not implemented:

- Edge rate limiting (Cloud Armor or API Gateway) as the first line of defense.
- A global LLM-call ceiling in Redis that serves fallback instead of 429.
- Pre-generating the 42 preset combinations with the Gemini Batch API.
- Gradual pool refresh.
- Excluding already-shown messages from sampling.
- Usage-weighted sampling.
- Semantic normalization of free text.
- Pool quality review.
- A Redis eviction policy and a managed Redis.
- A circuit breaker for the LLM.
- Fallback-rate and pool-hit-rate metrics with alerts.
- Timeout calibration with an eval script.
- Moving the fallback catalog to Firestore.

### Known limitations

- Without a trusted proxy in front of `web`, a client can spoof `X-Forwarded-For` and bypass the per-IP rate limit. In production the edge or load balancer overwrites the header, and the backend trusts only that hop.
- If the right-most `X-Forwarded-For` entry is not a valid IP, the BFF forwards no client IP, and those clients share one rate-limit bucket.

## 8. How AI was used

**Claude Code** implemented the code and tests in phases from [SPEC.md](SPEC.md): foundation, shared seams, parallel implementation with one subagent per area, Docker integration, end-to-end tests, browser checks run by parallel subagents, and an independent review.

**I (the developer)** made the product and architecture decisions (D1–D16) from AI-assisted analyses, reviewed every phase, and decided which review findings to fix.

The prompt of each phase is in [docs/ai/prompts/](docs/ai/prompts/). The project instructions and agent definitions given to the assistant are in [CLAUDE.md](CLAUDE.md) and [.claude/](.claude/).
