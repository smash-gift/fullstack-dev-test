# AGENTS.md

AI-powered gift card message suggester: a Fastify backend that asks an LLM for three short gift card messages, and a Next.js web app that consumes it. The spec is GitHub issue #1 on the fork. Product decisions live in `README.md`, technical decisions and trade-offs in `docs/technical.md`; this file holds operating rules only.

## Layout

- `backend/`: Fastify service (TypeScript, ESM). Layers: route, suggestion service, `LlmProvider` interface. The app is built by a factory so tests can inject fakes.
- `web/`: Next.js App Router app. The browser calls a Next.js Route Handler, which proxies to the backend. `web/AGENTS.md` holds Next.js-specific rules.
- `docs/agents/`: configuration for the engineering skills (issue tracker, triage labels, domain docs).

## Commands

Run from the repo root.

- `npm install`: install all workspaces.
- `npm run dev`: start the backend (port 4000) and the web app (port 3000) with hot reload.
- `npm run lint` / `npm run lint:fix`: Oxlint (type-aware).
- `npm run format` / `npm run format:check`: Oxfmt.
- `npm run typecheck`: TypeScript in both workspaces.
- `npm test`: Vitest in both workspaces.
- `npm run check`: lint, format check, type check, and tests, which is what CI runs.

## Linting and formatting

- After making code changes, run `npx oxlint --fix`, then run `npx oxfmt`.
- Before finishing, run `npx oxlint --deny-warnings --format=agent`.
- Oxfmt owns formatting: do not hand-format, and do not add Prettier or ESLint.

## Conventions

- Everything is in English: code, UI copy, generated messages, docs, and commit messages.
- Commits follow Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`, `refactor:`, `ci:`), with an optional scope such as `feat(backend):`.
- One pull request per ticket, stacked on the fork, with `nandomb/solution` as the final base.
- Tests exercise external behavior through the highest seam: HTTP (`inject`) for the backend, the rendered page for the web app. Do not test implementation details.

## Hard rules

- Never open an issue, pull request, comment, or push on the upstream `smash-gift/fullstack-dev-test` without the repository owner's direct, explicit authorization. Always pass `--repo NandoMB/fullstack-dev-test` to `gh`.
- The OpenAI API key lives only in the backend's server-side environment. It must never reach the browser.
- No secret uses the `NEXT_PUBLIC_` prefix.
- Never commit `.env` files. Only the `.env.example` files are committed.
- Raw LLM or backend errors are logged server-side and never sent to the client.

## Agent skills

### Issue tracker

GitHub Issues on the fork `NandoMB/fullstack-dev-test`; never on upstream `smash-gift/fullstack-dev-test`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
