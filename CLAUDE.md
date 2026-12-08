# CLAUDE.md

## Commands

- Install: `npm install`
- Run the API: TODO (T07: `docker compose up` starts the Firebase emulators)
- Run the app: TODO (T08; joins `docker compose up` in T10)
- Tests: `npm run test` — TODO (T01)
- Lint: `npm run lint` — TODO (T01)
- Typecheck: `npm run typecheck` — TODO (T01)
- Hook tests: `npm run test:hooks`

## Workflow

Spec-driven: `specs/spec.md` says what, `specs/plan.md` says how, and
`specs/tasks.md` is the order.

- One task at a time, with `/next-task`.
- Run the `reviewer` subagent on the task before marking it.
- Mark a task `[x]` only when its done criteria hold.

## Pitfalls

Anything that is not obvious from the code goes here.

## Decisions

- Architecture rules: @AGENTS.md (added in T01).
- Code, comments, commits and docs are in English.
- Comments explain why, never what.
