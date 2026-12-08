# Phase 8 — README and pull request

Session setup: start the session with `claude --chrome` · `/rename phase-8` · `/model sonnet` · `/effort low`

---

Read @SPEC.md and @CLAUDE.md. Rewrite `README.md` in English for the evaluators. Keep the original test statement available by moving it to `docs/test-statement.md` and linking it.

README sections:
1. **Overview** — what the app does, with the GIF from `docs/assets/main-flow.gif`.
2. **How to run** — `.env.example` → `.env`, `docker compose up --build`, app URL, how to run tests and E2E, local dev without Docker, what happens without an API key.
3. **Architecture** — a Mermaid diagram (browser → Next Route Handler → Express → Gemini / Redis), hexagonal backend layers, frontend layers, repository layout.
4. **API contract** — request, responses, error codes, headers (SPEC §4).
5. **Decisions and trade-offs** — model choice (Gemini 3.5 Flash-Lite vs GPT-6 Luna), structured output and prompt design, what counts as an LLM failure and how the client is informed (200 + `source`, neutral UI copy) and why, BFF vs direct calls, rate limiting (limit, behavior, Redis), cost and caching (message pool: what, why, trade-offs), English-only scope.
6. **Testing** — the test matrix and how each layer is tested.
7. **Production improvements** — SPEC §15.
8. **How AI was used** — Claude Code implemented the code and tests in phases from a spec, with parallel subagents for implementation and browser checks and an independent review; the developer made the product and architecture decisions (D1–D16) from AI-assisted analyses, reviewed every phase and decided on review findings. Link `docs/ai/prompts/`.

Then, using the browser (GitHub CLI is not installed): find the pull request from `candidate/gabriel-cancio` to `smash-gift/fullstack-dev-test:main` in the upstream repository's pull requests (create it only if none exists), update its description with a short summary of the README (what was built, how to run, key decisions, link to the README), and mark it as ready for review. Show me the PR URL.

Commit: `docs: write README with architecture, decisions and AI usage`.
