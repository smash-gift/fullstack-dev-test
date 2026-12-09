# Tasks

Mark a task `[x]` only when its done criteria hold and lint, typecheck and tests pass. One task, one or a few commits.

## Setup

- [x] T01 Repository setup: `gift-message-api` as an independent npm project (own TypeScript, Prettier, lockfile, `.editorconfig`, `.gitattributes`, `.nvmrc`, `.gitignore`), no workspaces and no root `package.json`, the Stop hook finding each project, `AGENTS.md`.
  Done: `npm install` and `npm run typecheck` pass in `gift-message-api`, and the Stop hook runs its checks.
- [x] T02 API contract: Zod schemas and types for request (with tone and exclude), response and error in `gift-message-api` (FR-02, FR-03). Also the API's ESLint (typescript-eslint) and Vitest, with `lint` and `test` scripts.
  Done: `npm run lint` checks the API and passes; tests for the request defaults and limits pass.

## API

- [x] T03 Domain: gift request value object, message rules, fallback catalog, error hierarchy (FR-03, FR-07, FR-10).
  Done: unit tests for normalization, each rule and fallback selection.
- [x] T04 Application: ports, retry policy, `SuggestMessages` use case (FR-08 to FR-12).
  Done: unit tests for the happy path, cache hit, exclude skipping the cache, each failure kind falling back, fallback not cached, backoff and budget, rate limit refusing before the LLM.
- [x] T05 Outbound adapters: OpenAI generator with structured output and versioned prompt, fake generator, Firestore cache and rate limit stores, in-memory versions for tests, logger, params (FR-05, FR-06, FR-13 to FR-15).
  Done: unit tests for error mapping, fake modes, and that user input never reaches the system prompt; Firestore adapters tested against the emulator.
- [x] T06 Cloud Function: HTTP function, token verification, request id, CORS off, error mapping (FR-01, FR-02, FR-04).
  Done: tests of the handler for 200, cache, fallback, 400, 401, 429 and 500.
- [x] T07 Emulator and Docker: `firebase.json`, `demo-` project, secrets for the emulator, Dockerfile for the emulator suite, `compose.yaml` (FR-20).
  Done: `docker compose up` serves the function and a `curl` with an emulator token gets suggestions.

## Web

- [x] T08 Scaffold: Next.js App Router, Tailwind, shadcn/ui, React Query provider, Firebase client with anonymous sign-in and emulator connection, server-only env. An independent npm project with the same per-project files as the API (Prettier, `.editorconfig`, `.gitattributes`, `.nvmrc`, `.gitignore`).
- [x] T09 Feature `gift-message`: model with the app's own copy of the contract, use-cases, api client, hooks, container and view components, tone, "Get different ones" (FR-16, FR-17, FR-19).
  Done: the page works on mobile and desktop.
- [x] T10 Route Handler proxy to the function (FR-18).
  Done: 400 without calling the function, token forwarded, 200/401/429 passed through, 502 when the function is down. The web service joins `compose.yaml`.
- [x] T11 Web tests: model rules (request building, error mapping), page states, Route Handler.

## Quality and docs

- [x] T12 Playwright: Birthday + Friend against the emulator with the fake provider, plus the fallback state.
- [x] T13 Prompt evals script (FR-21).
- [x] T14 README: run instructions, architecture diagram, decisions and trade-offs, cost and caching, AI usage.
- [x] T15 Final check: every acceptance item in `spec.md`, open the PR.
- [x] T16 List ids, free text and Portuguese messages: occasion and relationship as an English id from a list or free text in both contracts, Portuguese labels sent as ids by the app, messages (prompt, fallback catalog, fake provider) always in Brazilian Portuguese.
  Done: tests in both projects cover ids and free text; the fallback catalog passes the guardrails in pt-BR; spec, plan and README updated.
- [x] T17 Cache failures are not fatal: a failed cache read goes on to the LLM, and a failed write still returns the LLM answer, both logged as warnings (FR-11).
  Done: use case tests for a failed read and a failed write; spec, plan and README updated.
