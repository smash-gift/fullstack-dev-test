# CLAUDE.md

## Commands

Every npm command runs inside a project (`gift-message-api`, and
`gift-message-app` from T08); the root has no `package.json`.

- Install: `npm install`
- Run the API and the app, from the root (only Docker):
  `docker compose up --build` (the images hold a copy of the code, so
  `--build` picks up changes). The app is at `http://localhost:3000`, the
  function at
  `http://localhost:5001/demo-gift-message/us-central1/suggestions` and the
  Emulator UI at `http://localhost:4000`. Without `OPENAI_API_KEY` in `.env`
  (see `.env.example`) the API uses the fake provider.
- Run the app in dev mode, from `gift-message-app`, with only the API up
  (`docker compose up --build firebase`): copy `.env.example` to
  `.env.local`, then `npm run dev` (`http://localhost:3000`).
- Tests: `npm run test` (the API has it from T02, the app from T10)
- Firestore adapter tests (API, Java 21+): `npm run test:emulator`; without
  Java 21, from the root:
  `docker compose run --rm --build --entrypoint npm firebase run test:emulator`
- End-to-end (app, stack up with `LLM_PROVIDER=fake`): `npm run test:e2e`;
  for the fallback test, `FAKE_LLM_MODE=server_error` on both the stack and
  the run (first time: `npx playwright install chromium`)
- Prompt evals (API): `npm run evals`, with the root `.env` (a real key, or
  `LLM_PROVIDER=fake`); `EVALS_RUNS` sets the runs per case (default 3). It
  writes `scripts/evals-results/<promptVersion>.json`
- Lint: `npm run lint` (the API has it from T02)
- Typecheck: `npm run typecheck`
- Format: `npm run format`; check only: `npm run format:check`
- Hook tests, from the root (Node 22+): `node --test ".claude/hooks/*.test.mjs"`

## Workflow

Spec-driven: `specs/spec.md` says what, `specs/plan.md` says how, and
`specs/tasks.md` is the order.

- One task at a time, with `/next-task`.
- Run the `reviewer` subagent on the task before marking it.
- Mark a task `[x]` only when its done criteria hold.

## Pitfalls

Anything that is not obvious from the code goes here.

- TypeScript is pinned to `~6.0`: typescript-eslint supports `<6.1.0`, and
  TypeScript 7 is the native port, which it does not support yet.
- The Stop hook treats every top-level folder with a `package.json` as a
  project and runs its `typecheck`, `lint` and `test` from inside it. A
  `package.json` at the root or in a hidden folder is ignored.
- The format hook uses the Prettier of the edited file's project. Files outside
  a project (`specs/`, root docs, `.claude/`) are not formatted.
- Prettier reads only the `.gitignore` of the folder it runs in, so a
  project's build output goes in that project's own `.gitignore`.
- The API's `npm run test` skips the Firestore suites (they need
  `FIRESTORE_EMULATOR_HOST`); `npm run test:emulator` runs the whole suite
  against the Firestore emulator. firebase-tools refuses Java below 21: without
  it, run it in a container with JRE 21.
- The API's ESLint enforces the import rules of `AGENTS.md` with
  `no-restricted-imports`. It lists the modules from `src/modules/`, so a new
  module is checked with no change to `eslint.config.js`.
- The app's `typecheck` runs `next typegen` first: types such as
  `LayoutProps` come from `.next/types`, which a fresh checkout lacks.
- shadcn/ui v4 (`radix-nova`) has no `form`: use `field`. Its `cn()` comes
  from the `cn` package, re-exported in `shared/lib/utils.ts`.
- The HTTP contract is declared twice on purpose (the API's `contract.ts` and
  the app's `model/`). Change `specs/spec.md` and both sides together.

## Decisions

- Architecture rules: @AGENTS.md
- The API and the app are independent npm projects: no workspaces, no shared
  package, no root `package.json`. Each has its own Prettier, `.editorconfig`,
  `.gitattributes`, `.nvmrc` and `.gitignore` (decided on 2026-12-08).
- Code, comments, commits and docs are in English, except the root
  `README.md`, which is in Brazilian Portuguese (decided on 2026-12-09).
- Comments explain why, never what.
