# Phase 4 — Docker integration

Session setup: `/clear` · `/rename phase-4` · `/model sonnet` · `/effort medium`

---

Read @SPEC.md (§13, §16) and @CLAUDE.md. Make the full stack run with one command.

1. Finish the `tests` service: it waits for `backend` and `redis` to be healthy, then runs typecheck, lint, unit, integration (against the compose Redis) and component tests once and exits. A test failure must not stop the app services.
2. Run `docker compose up --build` and fix whatever breaks (workspace-aware Dockerfiles, `contracts` build order, env, healthchecks, `trust proxy` for the internal network).
3. Verify with real requests against `http://localhost:3000`:
   - with `GEMINI_API_KEY` set in `.env`: Birthday + Friend returns `source: "llm"`;
   - with the key removed: the app still starts and returns `source: "fallback"` with a `category`.
   Do not read or print `.env`; ask me to change it when needed.

Done when `docker compose up --build` is healthy, the `tests` service exits 0 and both checks above pass. Show me the relevant output. Commit: `build: run the full stack and test suite with docker compose`.
