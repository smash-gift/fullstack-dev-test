# Phase 1 — Foundation

Session setup: `/rename phase-1` · `/model opus` in plan mode (Shift+Tab) for the plan, then `/model sonnet` and `/effort low` to execute.

---

Read @SPEC.md (§2, §3, §12, §13) and @CLAUDE.md. Plan the foundation, show me the plan, and after I approve it, implement it.

Scope of this phase (no business logic yet):

1. Root: npm workspaces (`contracts`, `backend`, `web`), `tsconfig.base.json` (strict), ESLint (flat config) and Prettier, root scripts from SPEC §2, Vitest projects so `npm test` runs every workspace.
2. Install **every** dependency listed in SPEC §3 now, in the right workspace (runtime vs dev). Later phases must not install anything.
3. `contracts/`: package `@gift/contracts` compiled with `tsc` to `dist/`; for now only an empty `src/index.ts` and one placeholder test so the pipeline runs.
4. `backend/`: Express skeleton with `createApp(deps)` (no `listen` inside), `main.ts`, Zod-validated `config/env.ts` (SPEC §12, including the fake-provider rule), `GET /health` checking Redis `PING`, structured JSON logger, requestId middleware.
5. `web/`: Next.js App Router with Tailwind and shadcn/ui initialized (add the components we will need: button, input, card, badge, label), an empty page, `server-only` installed.
6. Docker: multi-stage Dockerfiles for backend and web (context = repo root, `npm ci` filtered by workspace), `compose.yaml` with `web`, `backend`, `redis`, `tests` and the `e2e` profile as in SPEC §13 (the `tests` and `e2e` commands can be placeholders for now), `compose.dev.yaml` publishing Redis 6379, `.env.example`.
7. Keep the existing `.nvmrc` (24) and `.gitignore`.

Done when, and show me the output of each:
- `npm run typecheck && npm run lint && npm test` pass;
- `docker compose -f compose.yaml -f compose.dev.yaml up -d redis` works and `GET /health` returns 200 when the backend runs locally.

Do not run the full `docker compose up --build` yet (phase 4).

Before committing:
- Update `docs/ai/prompts/phase-1-foundation.md` so its prompt section matches this exact prompt.
- The project files already in the repo (`.claude/`, `.gitignore`, `CLAUDE.md`, `SPEC.md`, `docs/`) go into this first commit together with the foundation.
- Stage the changes, run `git status --short` and confirm that no gitignored file is staged (in particular no `.env` and no personal local files). Show me that output.

Then commit: `chore: set up workspaces, tooling and service skeletons`.