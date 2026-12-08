# Tasks

Mark a task `[x]` only when its done criteria hold and lint, typecheck and tests pass. One task, one or a few commits.

## Setup

- [ ] T01 Monorepo: npm workspaces (`packages/*`, `gift-message-api`, `gift-message-app`), shared tsconfig, Prettier, root scripts.
  Done: `npm install` and `npm run typecheck` pass at the root.
- [ ] T02 `packages/contracts`: Zod schemas and types for request (with tone and exclude), response and error (FR-02, FR-03).
  Done: both apps can import `@gift/contracts`.

## API

- [ ] T03 Domain: gift request value object, message rules, fallback catalog, error hierarchy (FR-03, FR-07, FR-10).
  Done: unit tests for normalization, each rule and fallback selection.
- [ ] T04 Application: ports, retry policy, `SuggestMessages` use case (FR-08 to FR-12).
  Done: unit tests for the happy path, cache hit, exclude skipping the cache, each failure kind falling back, fallback not cached, backoff and budget, rate limit refusing before the LLM.
- [ ] T05 Outbound adapters: OpenAI generator with structured output and versioned prompt, fake generator, Firestore cache and rate limit stores, in-memory versions for tests, logger, params (FR-05, FR-06, FR-13 to FR-15).
  Done: unit tests for error mapping, fake modes, and that user input never reaches the system prompt; Firestore adapters tested against the emulator.
- [ ] T06 Cloud Function: HTTP function, token verification, request id, CORS off, error mapping (FR-01, FR-02, FR-04).
  Done: tests of the handler for 200, cache, fallback, 400, 401, 429 and 500.
- [ ] T07 Emulator and Docker: `firebase.json`, `demo-` project, secrets for the emulator, Dockerfile for the emulator suite, `compose.yaml` (FR-20).
  Done: `docker compose up` serves the function and a `curl` with an emulator token gets suggestions.

## Web

- [ ] T08 Scaffold: Next.js App Router, Tailwind, shadcn/ui, React Query provider, Firebase client with anonymous sign-in and emulator connection, server-only env.
- [ ] T09 Feature `gift-message`: model, use-cases, api client, hooks, container and view components, tone, "Get different ones" (FR-16, FR-17, FR-19).
  Done: the page works on mobile and desktop.
- [ ] T10 Route Handler proxy to the function (FR-18).
  Done: 400 without calling the function, token forwarded, 200/401/429 passed through, 502 when the function is down. The web service joins `compose.yaml`.
- [ ] T11 Web tests: use-cases, page states, Route Handler.

## Quality and docs

- [ ] T12 Playwright: Birthday + Friend against the emulator with the fake provider, plus the fallback state.
- [ ] T13 Prompt evals script (FR-21).
- [ ] T14 README: run instructions, architecture diagram, decisions and trade-offs, cost and caching, AI usage.
- [ ] T15 Final check: every acceptance item in `spec.md`, open the PR.
