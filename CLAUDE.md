# Source of truth
- SPEC.md holds every product and architecture decision. Follow it; do not redesign. If something in SPEC.md is impossible or contradictory, stop and ask.
- Items marked **(verify)** in SPEC.md must be checked against the installed library version before use.

# Commands
- Install (phase 1 only): `npm install`
- Typecheck all workspaces: `npm run typecheck`
- Lint: `npm run lint`
- All unit/component tests: `npm test`
- One test file: `npx vitest run path/to/file.test.ts`
- Local Redis for dev and integration tests: `docker compose -f compose.yaml -f compose.dev.yaml up -d redis`
- Full stack + tests: `docker compose up --build`
- E2E: `npm run test:e2e` (local) or `docker compose --profile e2e up --abort-on-container-exit`

# Conventions
- Everything in the repo is English: code, comments, test names, docs, commit messages.
- Backend is hexagonal: `domain/` and `application/` never import Express, `@google/genai` or Redis.
- Expected failures are `Result` values (`LlmFailure`), not exceptions.
- Shared contract lives only in `contracts/`. Never duplicate its schemas in `backend/` or `web/`.
- Web: components never call `fetch`; server modules import `server-only`; never use `NEXT_PUBLIC_` for the backend URL.
- Write the tests for an area first (SPEC.md §14 matrix), then the code that makes them pass.
- When reporting that tests pass, show the command and its final output.
- Commit at the end of each phase with a Conventional Commits message.

# Gotchas
- Do not install new dependencies after phase 1 unless strictly required; parallel subagents share the lockfile.
- The LLM is never called in tests: use the fake provider, port fakes or MSW.
- `LLM_PROVIDER=fake` only works with `APP_ENV=test`.
- Never read or print `.env`; use `.env.example` for variable names.
