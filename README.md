# Gift card message suggester

Pick an **occasion** and your **relationship** with the recipient, get **three short messages** written by an LLM (OpenAI `gpt-4o-mini`), and see the one you choose on a greeting card designed for that occasion. When the LLM is unavailable, curated messages take its place.

![Choosing an occasion, asking for suggestions, picking one and turning the card over](docs/images/demo.gif)

```bash
docker compose up --build   # then open http://localhost:3000 (no API key needed)
```

## At a glance

- **Runs without an API key.** Curated fallback messages, same UI, so anyone can try it.
- **A shared message bank.** Messages the LLM writes are reused across visitors, so the AI cost per request falls as usage grows.
- **The OpenAI key never leaves the backend.** The browser talks only to its own origin; a Next.js Route Handler proxies to a backend that is not published.
- **A measured prompt.** Evals against the real model found a language injection, and prompt v2 fixed it.
- **Tested end to end.** 87 backend and 39 web tests, Playwright against the real stack, and CI on every pull request.

| Part    | Stack                                                   | Folder                |
| ------- | ------------------------------------------------------- | --------------------- |
| Backend | Fastify, TypeScript, zod, OpenAI SDK                    | [`backend/`](backend) |
| Web app | Next.js App Router, Tailwind, shadcn/ui, TanStack Query | [`web/`](web)         |

The challenge statement is in [`docs/challenge.md`](docs/challenge.md). The spec and tickets are GitHub issues [#1](https://github.com/NandoMB/fullstack-dev-test/issues/1) to [#9](https://github.com/NandoMB/fullstack-dev-test/issues/9), plus [#18](https://github.com/NandoMB/fullstack-dev-test/issues/18) for the first card UI.

## Contents

- [Run it](#run-it)
- [How it works](#how-it-works)
- [Product decisions](#product-decisions)
- [Tests](#tests)
- [How I used AI](#how-i-used-ai)
- [Technical details](docs/technical.md): API contract, technical decisions and trade-offs, prompt evals, security, production considerations

## Run it

**No API key needed to try it.** Without `OPENAI_API_KEY`, the app runs end to end and answers every request with curated fallback messages, under a "standard messages" notice. With a key, the messages come from `gpt-4o-mini`, at about US$ 0.0001 per LLM call (measured by the [prompt evals](docs/technical.md#prompt-evals)), and nothing at all when the message bank already has messages to serve.

### Option A: Docker Compose (one command)

Requires Docker with Compose v2.

```bash
docker compose up --build
```

That is all. To use the LLM, or to set your own shared secret, copy `.env.example` to `.env` first and fill in `OPENAI_API_KEY` and, optionally, `INTERNAL_API_KEY` (`openssl rand -hex 32`). Without `.env`, Compose uses a local-only `INTERNAL_API_KEY`: the backend is not published, so only the web container can use it.

Open **http://localhost:3000**.

Only the web app is published (port 3000). The backend and Redis are reachable only inside the Compose network, and each service starts once the one it depends on is healthy.

### Option B: npm (development, hot reload)

Requires Node.js 20.9+ (24 recommended, see `.nvmrc`).

```bash
npm install
cp backend/.env.example backend/.env   # set INTERNAL_API_KEY, and OPENAI_API_KEY to use the LLM
cp web/.env.example web/.env           # set INTERNAL_API_KEY to the same value
npm run dev
```

Open **http://localhost:3000**. The backend listens on http://127.0.0.1:4000, but you never call it directly: the web app proxies to it.

Every environment variable, its default and what happens when it is missing: [technical details](docs/technical.md#environment-variables).

## How it works

```mermaid
flowchart LR
    subgraph browser [Browser]
      ui[Card designer UI] --> hook[useSuggestions<br/>TanStack Query, cache per pair]
      hook --> client[API client]
    end
    subgraph web [web: Next.js server]
      rh[Route Handler<br/>/api/suggestions]
    end
    client -->|POST /api/suggestions<br/>same origin| rh
    rh -->|POST /v1/suggestions<br/>x-api-key| route
    subgraph backend [backend: Fastify]
      route[Route<br/>auth · rate limit · validation] --> service[Suggestion service<br/>timeout · retry · dedupe]
      service --> bank[(Message bank<br/>Redis or in memory)]
      service --> provider[LlmProvider<br/>OpenAI adapter]
      service --> fallback[(Curated<br/>fallback messages)]
    end
    provider -->|Structured Outputs| openai[(OpenAI<br/>gpt-4o-mini)]
```

**Happy path:** the browser posts the occasion and relationship to the web app's Route Handler. The Route Handler adds the shared secret and calls the backend. The backend validates the input and, for a preset pair, serves three messages the person has not seen from the shared message bank. When the bank has none left, it asks the LLM for exactly three, re-validates them, drops repeats, adds the new ones to the bank and returns them.

**Fallback path:** if the LLM times out, errors, refuses or returns something invalid, the service logs the error and returns curated messages for that occasion instead.

Folder layout and layers: [technical details](docs/technical.md#code-layout).

## Product decisions

The challenge asks for three messages. I treated it as a product: someone wants a card that says the right thing, quickly, and the business wants that to stay cheap as it grows.

![The app: occasion, relationship and names on the left, the card with the chosen message on the right](docs/images/app.png)

| Decision                                                                                                                                                         | Why                                                                                                                           | Trade-off                                                        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| **A card, not a list.** Each occasion has its own design (palette, headline, tagline, drawn ornaments). The chosen message is written on a card that turns over. | People pick a message by picturing it on the card.                                                                            | More UI to build and test than a list.                           |
| **Always usable.** Without an API key, or when the LLM fails, the app serves curated messages with a short notice.                                               | Nobody hits a dead end, and anyone can try the app without a key.                                                             | Standard messages are less varied.                               |
| **One click for common cases.** Preset pills, plus "Other" for anything else. "Show me different ones" asks for new messages.                                    | Most people need birthday + friend, not a form.                                                                               | Presets must be kept in sync on both sides.                      |
| **Personal card, reusable message.** To, From, sign-off and font live only in the browser.                                                                       | The card feels personal, names never reach the AI, and the same message can serve everyone.                                   | The message itself never mentions the name; the salutation does. |
| **Cost falls as usage grows.** A shared message bank reuses what the LLM already wrote ([details](docs/technical.md#message-bank-and-cost)).                     | A popular pair stops costing anything. With paid credits per click, revenue per click stays while AI cost trends toward zero. | Shared state to keep (Redis in production).                      |
| **Privacy by default.** "Other" text is never stored or shown to anyone else, and the field says it goes to the AI writer.                                       | Free text can hold names; it must not leak to other people.                                                                   | "Other" always costs an LLM call.                                |
| **Suggestions belong to their pair.** Changing the occasion hides the list; coming back shows it again from the client cache.                                    | A Christmas message never lands on a birthday card.                                                                           | Each pair is cached in the browser for the visit.                |

The technical decisions behind these (LLM failures, prompt design and evals, rate limiting, the message bank, the proxy) are in [technical details](docs/technical.md#technical-decisions).

## Tests

```bash
npm run check        # lint (Oxlint, type-aware) + format check (Oxfmt) + typecheck + tests
npm test             # unit and component tests only
npm run test:e2e     # end-to-end tests (first time: npx playwright install chromium)
```

The GitHub Actions CI runs `check`, the end-to-end tests, and builds both Docker images on every pull request.

87 backend tests, 39 web tests, end-to-end tests with Playwright against the real stack, and prompt evals against the real model. What each covers: [technical details](docs/technical.md#tests).

## How I used AI

AI use was expected for this role. I used **Claude Code (Claude Opus 5.5)** as a pair for the whole project.

1. **Planning by interview.** Claude asked design questions one round at a time, each with a recommended answer. Nothing was built until the whole design was agreed.
2. **Spec and tickets.** The design became a spec ([#1](https://github.com/NandoMB/fullstack-dev-test/issues/1)), split into vertical-slice tickets (#2–#9, #18), each a working path through backend, proxy, UI and tests.
3. **One stacked pull request per ticket** (#10–#17, #19), each with tests and real evidence (runs against OpenAI, `curl`, Docker), reviewed and merged in order.
4. **Guardrails:** `AGENTS.md` holds the commands, conventions and hard rules ("the API key never reaches the browser", "nothing on the upstream repo without my authorization"), and a hook lints and formats every file the agent edits.

Claude wrote most of the code and tests. I set the direction, especially on the product side: usability, customization, cost and monetization (see [Product decisions](#product-decisions)). I reviewed every change, and caught the UI bugs that tests did not cover: messages overflowing the card, a message staying on the card after the occasion changed, and suggestions lost when switching pairs. Claude flagged its own deviations from the spec for review instead of changing it silently (Node 24, `413` for oversized bodies, `503`/`502` for a broken backend). The prompt evals found a real injection, fixed in prompt v2.
