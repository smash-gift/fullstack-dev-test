# Phase 5 — Automated E2E

Session setup: `/clear` · `/rename phase-5` · `/model sonnet` · `/effort low`

---

Read @SPEC.md (§11, §13, §14 last row) and @CLAUDE.md. Add Playwright end-to-end tests in `web/e2e/`.

1. Projects: desktop Chrome and a mobile device (e.g. iPhone 13), `fullyParallel: true`.
2. Scenarios:
   - Birthday + Friend via chips → 2–3 suggestion cards with the "Suggestions for you" title (backend with `LLM_PROVIDER=fake`, `APP_ENV=test`);
   - no-key path → fallback cards with the neutral title "Popular messages for birthdays", no error wording on the page;
   - inline validation for an empty field;
   - axe check on the main page with no serious or critical violations.
3. `npm run test:e2e` runs them locally against a running stack; the `e2e` compose profile runs the same suite in the Playwright image against a stack configured with the fake provider.

Done when `npm run test:e2e` passes locally and `docker compose --profile e2e up --abort-on-container-exit` passes once. Show me the summary output. Commit: `test(web): add end-to-end tests for the main flow`.
