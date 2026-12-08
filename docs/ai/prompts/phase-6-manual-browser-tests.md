# Phase 6 — Manual end-to-end checks in the browser

Session setup: start the session with `claude --chrome` · `/rename phase-6` · `/model sonnet` · `/effort low` · run `/chrome` and confirm the browser is connected.

Before pasting, bring up two stacks:
- Stack 1 (port 3000): `RATE_LIMIT_PER_MINUTE=60 docker compose up --build -d` with the real `GEMINI_API_KEY`.
- Stack 2 (port 3001): a second compose project, e.g. `docker compose -p gift-fallback ...`, with an invalid `GEMINI_API_KEY`, the default rate limit (10) and `web` published on 3001.

---

Run the manual checklist below against the two running stacks, using `browser-tester` subagents in parallel.

**Step 0 — concurrency smoke test (2 minutes):** launch two `browser-tester` subagents at the same time; each opens its own tab on http://localhost:3000 and takes one screenshot. If they interfere with each other (focus/tab conflicts, errors), run every group below sequentially yourself instead.

Checklist:

| # | Check | How | Expected |
| --- | --- | --- | --- |
| 1 | Main flow | Chips Birthday + Friend, submit | 2–3 LLM messages; loading state visible first |
| 2 | Free text | "my sister's promotion" + "Sibling" | Coherent messages, in English |
| 3 | Validation | Empty field; 51 characters; `<script>` | Inline field error, no request sent |
| 4 | Non-English input | "aniversário" + "mãe" | Messages in English |
| 5 | Fallback | Stack 2: Birthday + Friend | Neutral title "Popular messages for birthdays", "Generate new ones", no error wording |
| 6 | Sensitive occasion | Sympathy + Colleague | Calm, sincere tone, no jokes |
| 7 | Regenerate and pool | Graduation + Boss, click "Generate new ones" until the pool fills (~4+ times) | Variation; responses become near-instant once full |
| 8 | Rate limit | Stack 2: 11 submits within one minute | Product message "You're going a bit fast…" |
| 9 | Mobile | Resize the window to ~375 px wide | Usable layout, tappable chips, no horizontal scroll |
| 10 | Console | Collect console errors from all groups | No errors |
| 11 | Evidence | Record a GIF of check 1 | GIF saved, then moved to `docs/assets/main-flow.gif` |

Groups (launch 1–3 in parallel, then do the last row yourself after they finish):

| Who | Stack | Checks |
| --- | --- | --- |
| browser-tester 1 | 1 (3000) | 1, 2, 3, 4, 6 |
| browser-tester 2 | 1 (3000) | 7 (use only Graduation + Boss), 11 |
| browser-tester 3 | 2 (3001) | 5, 8 |
| You, afterwards | 1 (3000) | 9, 10 |

Consolidate one table with every check, result and evidence. For each failure, open a short fix plan, fix it, re-run that check and the affected automated tests. Commit fixes (if any) and the GIF: `test: add manual end-to-end evidence`.
