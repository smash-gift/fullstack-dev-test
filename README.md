# AI Gift Card Message Suggester

Solution to the [Smash Gift Full Stack Developer AI-First test](https://github.com/smash-gift/fullstack-dev-test) by Gabriel Lacerda.

Pick an occasion and a relationship, and the app suggests 3 short gift card messages written by an OpenAI model. When the LLM fails, the user still gets useful messages and a clear notice.

## At a glance

**Run it:** `cp .env.example .env` (the OpenAI key is optional), then `docker compose up --build`, then open http://localhost:3000.

**Key decisions** (details in [Decisions and trade-offs](#decisions-and-trade-offs)):

- **LLM failures never reach the user.** Timeouts, 429s, 5xx and invalid output get 1 retry within a 15s budget, then curated fallback messages with `source: "fallback"`, and the UI says so.
- **The browser talks to a Next.js Route Handler (BFF), not to the backend.** Without auth, a public backend would be an open door to the LLM quota.
- **Cost:** Redis cache per occasion + relationship (24h) and a per-IP rate limit. nginx sets the client IP so the limit can't be bypassed with a fake header.
- **Prompt safety:** user input goes to the model as JSON data, separate from the instructions. The output uses a strict JSON Schema and is validated again with zod.
- **Tests:** each layer is tested where its bugs would show up: the API with a fake LLM, the UI states with a mocked client, Playwright end to end (desktop and mobile), and one live test against OpenAI.

**Where to look first:**

- [`backend/src/suggestions/service.ts`](backend/src/suggestions/service.ts): cache → LLM → fallback
- [`backend/src/llm/`](backend/src/llm/): provider interface, OpenAI call, prompt, retry/timeout
- [`web/src/components/suggester/`](web/src/components/suggester/) and [`web/src/hooks/use-suggestions.ts`](web/src/hooks/use-suggestions.ts): UI and state
- [`web/src/app/api/suggestions/route.ts`](web/src/app/api/suggestions/route.ts): the BFF

| Folder | What it is |
|---|---|
| `backend/` | Express + TypeScript API: OpenAI Responses API, retry, fallback, Redis cache, rate limiting |
| `web/` | Next.js (App Router) + TypeScript + Tailwind + shadcn/ui, with the BFF Route Handler |
| `proxy/` | nginx config for the public entry point in Docker; sets the client IP used for rate limiting |

## Quick start (Docker)

Requirements: Docker with Compose v2.

```bash
cp .env.example .env              # add OPENAI_API_KEY (optional, see below)
docker compose up --build
```

Open **http://localhost:3000**.

| Service | URL | Notes |
|---|---|---|
| proxy | http://localhost:3000 | The app, through nginx (the only public entry point) |
| web | internal | Next.js app and BFF |
| backend | internal | Reached only through the web BFF |
| redis | internal | Cache and rate limit store |

**No API key?** The app still runs: every request gets the fallback messages, and the UI shows the "standard messages" notice. This lets you check the whole flow without a key. Keys are created at [platform.openai.com](https://platform.openai.com/api-keys).

### Running the E2E tests in Docker

```bash
docker compose -f docker-compose.yml -f docker-compose.e2e.yml up --build --exit-code-from e2e
docker compose -f docker-compose.yml -f docker-compose.e2e.yml down
```

This runs the full stack with a deterministic fake LLM (`LLM_PROVIDER=fake`) and runs Playwright against it on a desktop and a mobile viewport.

## Running without Docker

Requirements: Node.js 22.12+ (required by Vitest 5 and jsdom; the app itself runs on Node 20.9+). Redis is optional: without `REDIS_URL` the backend uses an in-memory cache and rate limit.

Stop the Docker stack first (`docker compose down`): its nginx uses port 3000.

```bash
# terminal 1: backend on http://localhost:4000
cd backend
npm ci
OPENAI_API_KEY=your-key npm run dev

# terminal 2: web on http://localhost:3000
cd web
npm ci
npm run dev        # API_URL defaults to http://localhost:4000
```

<details>
<summary><strong>Configuration</strong></summary>

Backend (environment variables, validated at startup in [`backend/src/config.ts`](backend/src/config.ts)):

| Variable | Default | Description |
|---|---|---|
| `OPENAI_API_KEY` | unset | Without it, every request is answered with fallback messages |
| `OPENAI_MODEL` | `gpt-6-luna` | OpenAI model id |
| `LLM_PROVIDER` | `openai` | `fake` = deterministic provider used by E2E tests |
| `LLM_TIMEOUT_MS` | `8000` | Timeout per LLM attempt |
| `LLM_MAX_RETRIES` | `1` | Retries for retryable failures |
| `LLM_TOTAL_BUDGET_MS` | `15000` | Total time for all attempts (max 18000, below the BFF's 20s timeout) |
| `REDIS_URL` | unset | Unset = in-memory cache and rate limit |
| `CACHE_TTL_SECONDS` | `86400` | Cache TTL |
| `RATE_LIMIT_MAX` / `RATE_LIMIT_WINDOW_MS` | `10` / `60000` | Requests per IP per window |
| `TRUST_PROXY_HOPS` | `0` | Trusted proxies in front of the API (`1` behind the Next.js BFF) |

Web: `API_URL` (default `http://localhost:4000`) is the backend base URL. It is read on the server at runtime, so it can change without rebuilding the image.

</details>

## Tests

```bash
cd backend && npm test            # API tests with a fake LLM (no key, no network)
cd backend && npm run test:live   # 1 test against the real OpenAI API; skipped without OPENAI_API_KEY
cd web && npm test                # component tests (Vitest + Testing Library)
cd web && npx playwright install chromium && npm run test:e2e   # E2E; starts backend (fake LLM) and web automatically
```

## Architecture

```mermaid
flowchart LR
    U[Browser] -->|POST /api/suggestions| P[nginx<br/>sets X-Forwarded-For]
    P --> W[Next.js<br/>Route Handler / BFF]
    W -->|POST /v1/suggestions<br/>X-Forwarded-For| B[Express API]
    B -->|rate limit + cache| R[(Redis)]
    B -->|timeout + 1 retry| G[OpenAI]
    B -.->|LLM failed| F[Fallback messages]
```

nginx is the only public entry point and sets the real client IP. The Route Handler validates the input and calls the backend over the internal network. The backend applies the rate limit, validates the input, checks the cache, calls OpenAI on a miss, and falls back to curated messages if the LLM fails.

<details>
<summary><strong>Project structure</strong></summary>

```
backend/src
├── config.ts              env parsing and validation (zod)
├── index.ts               composition root: wires Redis, provider, service, app
├── http/                  Express app, error responses, rate limiter
├── llm/
│   ├── provider.ts        LlmProvider interface + normalized LlmError
│   ├── openai.ts          OpenAI implementation (Responses API)
│   ├── output.ts          model output parsing and validation
│   ├── prompt.ts          system prompt and response JSON schema
│   ├── resilience.ts      timeout + retry with backoff
│   ├── fake.ts            deterministic provider for tests/E2E
│   └── unconfigured.ts    used when there is no API key
├── cache/store.ts         KeyValueStore: Redis and bounded in-memory implementations
└── suggestions/           schemas, service (cache → LLM → fallback), cache keys, fallback messages

web/src
├── app/page.tsx                    page (server component)
├── app/api/suggestions/route.ts    BFF Route Handler
├── components/suggester/           UI: form, choice chips, results
├── components/ui/                  shadcn/ui primitives
├── hooks/use-suggestions.ts        state: idle | loading | success | error
└── lib/
    ├── suggestions/api-client.ts   browser → /api/suggestions, returns a typed Result
    ├── suggestions/contract.ts     zod schemas for the API contract
    └── server/backend.ts           server-only client for the Express API
```

</details>

UI, API client and state are separated: components only render and emit events, `use-suggestions` owns the request state, and `api-client` is the only code in the browser that knows about HTTP.

## API contract

### `POST /v1/suggestions` (backend)

Request:

```json
{ "occasion": "Birthday", "relationship": "Friend" }
```

Both fields are required, 2–40 characters, letters, numbers, spaces and basic punctuation only. Any text is accepted, not only the presets.

| Status | Body | When |
|---|---|---|
| `200` | `{ "suggestions": string[], "source": "llm" \| "cache" \| "fallback" }` | Always when the input is valid, including when the LLM fails |
| `400` | `{ "error": { "code": "INVALID_INPUT", "message", "fields" } }` | Invalid or malformed input |
| `429` | `{ "error": { "code": "RATE_LIMITED", "message" } }` + `Retry-After` and `RateLimit` headers | Rate limit exceeded |
| `500` | `{ "error": { "code": "INTERNAL_ERROR", "message" } }` | Unexpected bug; never includes stack traces |

```bash
# backend running locally with npm run dev
curl -s -X POST http://localhost:4000/v1/suggestions \
  -H 'Content-Type: application/json' \
  -d '{"occasion":"Birthday","relationship":"Friend"}'
# {"suggestions":["...","...","..."],"source":"llm"}
```

`GET /healthz` returns `{ "status": "ok", "redis": "up" | "down" | "not_configured" }`.

### `POST /api/suggestions` (web BFF)

Same contract, plus `502 { "error": { "code": "UPSTREAM_UNAVAILABLE" } }` when the backend is unreachable or returns something unexpected.

## Decisions and trade-offs

### Browser → Route Handler (BFF) → backend

I chose a Route Handler (BFF) because, without authentication in this scope, exposing the backend to the browser would create a public endpoint consuming the LLM quota. The BFF keeps the backend on the internal network, avoids CORS, and reads the backend URL at runtime. I did not use a Server Action because Server Actions are designed for mutations, run sequentially per client and do not give an explicit HTTP endpoint.

In a larger product with authentication (e.g. Firebase Auth/App Check) or an API gateway, exposing the backend directly may be the better option, for example to serve other clients (mobile, partners) or to save one network hop. CORS alone would not protect an exposed backend: it is a browser rule, not an access control.


### What counts as an LLM failure, and how the client sees it

All provider errors are normalized into an `LlmError` with a `kind`:

| Kind | Example | Retried? |
|---|---|---|
| `timeout` | No answer in 8s | Yes |
| `rate_limited` | OpenAI 429 | Yes |
| `server_error` | OpenAI 5xx | Yes |
| `network` | DNS or connection failure | Yes |
| `client_error` | Invalid key, other 4xx | No, retrying won't help |
| `invalid_output` | Not JSON, wrong shape, fewer than 2 valid distinct suggestions | No |
| `not_configured` | No API key | No |

There is 1 retry with backoff (300ms) for retryable kinds, inside a total budget of 15s for all attempts. The budget always ends before the BFF's 20s timeout, so whatever `LLM_TIMEOUT_MS` and `LLM_MAX_RETRIES` are set to, an LLM failure becomes a fallback response and never a 502. It also avoids piling retries on a struggling provider.

When everything fails, the backend answers **200** with curated messages for the occasion (or generic ones) and `source: "fallback"`:

- **Why 200:** the request was fulfilled with usable content, and the user's goal is a message for the card. Error statuses are reserved for things the client can act on (invalid input, rate limit).
- **Transparency:** `source` lets the UI tell the user these are standard messages and invite them to try again later.
- **Safety:** raw errors, provider names and stack traces never reach the client. The detailed error is logged on the server with its `kind`, which is what monitoring and alerts would use.
- **No caching:** fallback responses are never cached, so the next request tries the LLM again.

### Prompt design

- Instructions live in the **`instructions`** (system) field. User input is sent separately as **JSON data**, and the prompt tells the model to treat it only as data. Together with strict input validation (length and charset), this limits prompt injection through the free-text "Other" field.
- **Structured output:** Structured Outputs with a strict JSON Schema (`text.format: json_schema`, `strict: true`). The output is still validated with zod: each message is trimmed and must have 1–220 characters, invalid messages are dropped, duplicates are removed, and the response is accepted only if at least 2 distinct messages remain.
- **Tone:** the prompt asks for 3 clearly different messages (heartfelt, playful, simple) adapted to the relationship, with no placeholders, emojis or signatures.
- **Model settings:** `gpt-6-luna`, OpenAI's most efficient model for focused high-volume tasks, with `reasoning.effort: none` and `max_output_tokens: 512` to keep latency and cost low, since short creative text does not benefit from reasoning. Variety comes from the prompt asking for three different styles. `store: false`, since there is no reason to keep user inputs on the provider side. The SDK's built-in retries are disabled (`maxRetries: 0`) so timeout and retry policy live in one place (`resilience.ts`).

### Rate limiting

- **Limit:** 10 requests per minute per client IP on `/v1/suggestions` (configurable), stored in Redis so it works across multiple backend instances.
- **When exceeded:** `429` with a JSON error, `Retry-After` and the standard `RateLimit` headers. The UI shows the message and a "Try again" button.
- **Client IP:** the rate limit needs an IP the client cannot choose. Next.js keeps any `X-Forwarded-For` the client sends, and a Route Handler has no access to the socket address. So in Compose, nginx is the only public entry point and overwrites the header with `$remote_addr`. The BFF forwards that value, and the backend trusts exactly one proxy hop (`trust proxy = 1`). The backend port is not published, so every request goes through nginx. In production this is the job of the load balancer in front of the app. When running `npm run dev` without nginx, the header can be spoofed, which is fine for local development.
- **If Redis is down:** the limiter fails open (`passOnStoreError`). I prefer keeping the feature available over blocking every user.

### Caching and cost

**Implemented:** a Redis cache keyed by normalized `occasion + relationship` (case and whitespace insensitive), TTL 24h, storing only successful LLM results. The presets give 25 common combinations, so most traffic should be served from cache.

- **Trade-off:** the same pair returns the same messages for 24 hours, so there is less variety for repeated requests.
- **If Redis is down:** the cache fails open. Reads count as a miss, writes are skipped and a warning is logged. The feature keeps working, only more expensive.
- **Why Redis and not in memory:** Docker makes Redis essentially free to run here. It also survives backend restarts and is shared across instances. An in-memory implementation behind the same `KeyValueStore` interface is used in tests and when running without Redis. It is capped at 1,000 entries and drops expired entries first, then the oldest.

How I would reduce cost further in production:

- Pre-generate a pool of N variations per preset pair (offline or in a cheap batch) and serve them at random. This gives variety at near-zero cost per request.
- Use the cheapest model that passes a quality eval, cap output tokens, and keep reasoning effort at `none`. OpenAI's Batch API halves the cost of pre-generating message pools.
- Use per-user quotas once there is authentication, plus a global spend alert and a circuit breaker that switches to fallback when the provider is failing or the budget is exhausted.
- Normalize or classify free-text inputs into known occasions so they also hit the cache.
- Track tokens and cost per request in logs and metrics.

### Validation and contract

- The backend is the source of truth and validates everything with zod.
- The web validates the same rules for instant feedback, and the BFF validates the backend's responses before passing them on.
- The schemas are **mirrored** in `web/src/lib/suggestions/contract.ts` rather than shared through a package. With a single endpoint, a shared package or OpenAPI codegen would add more build and Docker complexity than it saves. The E2E tests catch contract drift between the two.

### Tests: each layer is tested at the level where its bug would show up

| Layer | Tool | What it covers |
|---|---|---|
| Backend API | Vitest + supertest, real Express app with a fake LLM | Happy path, cache hit, fallback for each failure kind (incl. timeout), retry only for retryable errors and within the total budget, occasions named like `Object.prototype` members, no leaked internals, fallback not cached, validation (400 with field errors, malformed JSON), rate limit (429 + `Retry-After`), cache store down, cache entries with an unexpected shape treated as a miss, bounded in-memory store |
| LLM output parsing | Vitest | Valid output, de-duplication, invalid items dropped, invalid JSON, wrong shape, fewer than 2 valid messages |
| Real OpenAI | `npm run test:live` | Response shape against the real API; skipped without a key |
| UI states | Vitest + Testing Library, `api-client` mocked | Loading → suggestions for Birthday + Friend, error + retry, fallback notice, "Other" left empty blocks submit, both fields required |
| Full integration | Playwright (desktop + mobile), fake LLM | Browser → Route Handler → backend → Redis, for the happy path and the fallback path |

- **Fake LLM in backend and E2E tests:** the fallback tests need failures on demand (429, 5xx, timeout, invalid JSON), and the assertions need deterministic output. It also avoids requiring an API key, network or quota. `test:live` covers what the fake cannot: prompt, SDK or response-format drift.
- **Mocked `api-client` in component tests:** these tests check how the UI reacts to every possible response, which is hard to force in an E2E run. Playwright then checks that the layers actually work together, on a mobile viewport too.

## How I used AI

I built this test with **Claude Code (Claude Opus 5.5)** as a pair programmer: I discussed the decisions with it and it wrote most of the code under my direction. I reviewed the code and pushed back where its suggestions didn't hold up.

Decided or changed by me:

- **Stack:** Express, Tailwind + shadcn/ui, TypeScript end to end, Docker so that reviewers run one command.
- **Redis:** I replaced the proposed in-memory cache and rate limit with Redis, so state is shared across instances, keeping an in-memory implementation behind the same interface for local runs and tests.
- **Browser → backend:** I chose the BFF Route Handler as the option closest to production for an unauthenticated app, and defined when exposing the backend would be the better choice.
- **E2E tests:** I rejected a component-tests-only plan, since mocked tests don't prove the layers work together. I required Playwright against the real stack with a deterministic fake LLM, plus `test:live` for the real provider.
- **Code style:** no code comments; rationale lives in this README.
- **Reviews:** I ran AI security and code reviews and checked each finding before acting on it. One was confirmed by reproducing it: the rate limit could be bypassed with a fake `X-Forwarded-For`, which led to the nginx entry point. Another was wrong: Next.js does fill in the client IP when the header is missing. I fixed the valid ones and left out the ones that weren't worth it.
- **File-by-file review:** I reviewed every file the assistant wrote before committing, and that review changed the code:
  - Invalid messages from the model are now dropped one by one, instead of one bad item sending the whole response to the fallback.
  - I removed a dead `X-Real-IP` fallback in the BFF and nginx: the client IP always arrives in `X-Forwarded-For`.
  - I simplified a type-narrowing expression around `Retry-After`.
  - I aligned the web contract with the backend guarantee of at least 2 suggestions.
  - I stopped publishing the backend port in Docker Compose. Calls to it skipped nginx, so a fake `X-Forwarded-For` could get around the rate limit; nginx is now the only entry point.
- **Scope:** I stopped feature work once the requirements were covered and kept the README scannable rather than adding complexity.

