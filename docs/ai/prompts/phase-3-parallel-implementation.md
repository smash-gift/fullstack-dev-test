# Phase 3 — Parallel implementation

Session setup: `/clear` · `/rename phase-3` · `/model sonnet` · `/effort medium`. Start local Redis first: `docker compose -f compose.yaml -f compose.dev.yaml up -d redis`.

---

Read @SPEC.md and @CLAUDE.md. The seams from phase 2 are in place. Implement the four areas below **in parallel**, one `area-implementer` subagent each, launched at the same time. Give each subagent a closed briefing with: its SPEC sections, the files/folders it owns, its test-matrix rows (SPEC §14) and the exact command to run only its tests. Subagents must not edit seams, `package.json` files or the lockfile.

| Area | Owns | SPEC | Test-matrix rows |
| --- | --- | --- | --- |
| A. Domain + use case | `backend/src/domain/` (rules, fallback catalog), `backend/src/application/` (call policy, use case) and their tests | §5, §6.1, §6.4, §7, §8, §9 (use-case side) | Pipeline, Failure policy, Fallback |
| B. Outbound adapters | `backend/src/adapters/outbound/` (gemini incl. prompt from §6.2 verbatim, fake, redis client, RedisSuggestionPool) and their tests | §6.2, §6.3, §9, §10 store | Gemini adapter (MSW), Pool integration against local Redis |
| C. HTTP edge | `backend/src/adapters/inbound/http/`, `backend/src/main.ts` (composition root) and their tests | §4, §7.2, §10, §12 | Rate limit, HTTP routes with Supertest, error mapping, /health |
| D. Frontend | `web/src/features/`, `web/src/lib/api/`, `web/src/server/`, `web/src/app/` | §11 | Route Handler (MSW), presenters, page/component tests (MSW) |

Notes for the briefings:
- Area A uses only port fakes from `backend/test/helpers/`; area C composes real adapters only in `main.ts` and tests the app with fakes via `createApp(deps)`.
- Area B items marked **(verify)** in SPEC must be checked in the installed `@google/genai` / `express-rate-limit` versions.
- Area D builds the UI with the shadcn/ui components from phase 1, mobile-first.

When all four report back, integrate: run `npm run typecheck && npm run lint && npm test` (including the Redis integration tests against local Redis), fix what does not fit together, and show me the final output. If anything in an area is unfinished, finish it yourself before closing the phase.

Commit per area or once at the end, Conventional Commits, e.g. `feat(backend): implement suggestion use case with fallback and message pool`.
