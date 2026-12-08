# Phase 7 — Independent review

Session setup: `/clear` · `/rename phase-7` · `/model opus` · `/effort medium`

---

1. Run `/code-review` on the diff of this branch against `main`.
2. Use a subagent to review the whole implementation against @SPEC.md: check that every requirement in §4–§13 is implemented and every row of the §14 matrix has tests. Report only gaps that affect correctness, safety or the evaluation criteria; skip style.
3. Show me a single consolidated list of findings, ranked by severity, before changing anything.

After I decide which findings to fix, fix them, run `npm run typecheck && npm run lint && npm test` and show the output. Commit: `fix: address review findings`.

Do not make any live Gemini calls in this phase; the free-tier quota is exhausted for today.
