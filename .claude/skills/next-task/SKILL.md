---
name: next-task
description: Implements the next unchecked task of specs/tasks.md, tests first, reviewed and in one commit, then stops.
disable-model-invocation: true
---

Implement exactly one task of `specs/tasks.md`, then stop.

## 1. Find the task

Read `specs/tasks.md` and take the first line that starts with `- [ ] T`. If
every task is checked, say so and stop.

## 2. Read what the task needs

- Only its section of `specs/plan.md`: find `## T03` with Grep (`-n`) and Read
  from that line to the next `## ` heading (offset and limit), never the whole
  file. It holds the task's recorded deviations. Read the Architecture section
  too only when the task touches layers or imports.
- Every FR it cites in `specs/spec.md`.
- `AGENTS.md` (it arrives with T01) and `CLAUDE.md`.

## 3. Ask for the go-ahead

Say in at most 3 lines what you will do: the task id, the files, and the tests.
Then ask for the ok, and wait. Touch no file before the user agrees.

## 4. Tests first, then the code

- A task that changes code: first write or extend the tests that cover it,
  from the spec and the plan, unless an earlier task already wrote them. Run
  them and check that they fail for the expected reason. Then implement until
  they pass.
- A task that only writes tests: write them from the spec and the plan, and
  run them.
- Docs or configuration only: no tests.
- Do only this task. If it needs something another task owns, stop and say so.
- If the task cannot be done as `specs/plan.md` says (another version, another
  approach, another file), stop before going that way. Explain the deviation
  in at most 2 lines and ask for the ok with AskUserQuestion. If the user
  agrees, record it in `specs/plan.md`, in the task's section, with the task
  id and the reason, so it goes into the task's commit. If not, stop.

## 5. Check

Run the checks of the Stop hook (`.claude/hooks/stop-checks.mjs`) in every
project (each top-level folder with a `package.json`): `npm run typecheck`,
`npm run lint` and `npm run test` from inside the project's folder. A script
that does not exist yet is skipped, as the hook does. If the task touched
`.claude/hooks/`, also run `node --test ".claude/hooks/*.test.mjs"`. Fix until
all pass. Run them yourself: after the commit the tree is clean, and the hook
skips them.

## 6. Review

Run the `reviewer` subagent with the task id and the list of changed files.
Fix every problem it reports, run step 5 again, and repeat until it reports
none. If you think a finding is wrong, say why in your report instead of
changing the code.

## 7. Mark and commit

1. Mark the task `[x]` in `specs/tasks.md` only if its done criteria hold, so
   the mark goes into the same commit.
2. Make one commit with only the files of this task, with a single `-m` in
   Conventional Commits, in English, at most 72 characters. Scope: `api`
   (`gift-message-api`), `app` (`gift-message-app`) or `harness` (tooling,
   `.claude/`, root config).
3. Never push.

## 8. Report and stop

At most 5 lines: what changed and where, the commit, the reviewer's result,
and anything left open. Then stop. Never start the next task: the user runs
`/next-task` again.
