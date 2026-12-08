# Phase 6 — Manual end-to-end checks in the browser

Session setup: start the session with `claude --chrome` · `/rename phase-6` · `/model sonnet` · `/effort low` · run `/chrome` and confirm the browser is connected.

---

Run the manual end-to-end checks of phase 6 in the browser, using `browser-tester` subagents in parallel. Gemini's free-tier quota is tight today and its failures come in clusters, so keep real LLM calls to a minimum.

**Setup (do it yourself before Step 0):**
- Stack 1 (port 3000): `RATE_LIMIT_PER_MINUTE=60 docker compose up -d --build web backend redis`, with my real key from .env (never read .env).
- Stack 2 (port 3001): a second project `-p gift-fallback` with `GEMINI_API_KEY=invalid` set in the shell (it overrides .env), the default rate limit (10) and `web` published on 3001. If compose.yaml has a fixed web port, add a `WEB_PORT` variable with default 3000 (commit it) rather than an override file.
- Confirm both stacks answer before continuing.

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
| 7 | Regenerate and pool | Graduation + Boss, click "Generate new ones" until responses become near-instant (pool full), then stop | Variation; near-instant once full |
| 8 | Rate limit | Stack 2: 11 submits within one minute | Product message "You're going a bit fast…" |
| 9 | Mobile | Resize the window to ~375 px wide | Usable layout, tappable chips, no horizontal scroll |
| 10 | Console | Collect console errors from all groups | No errors |
| 11 | Evidence | Record the GIF while doing check 1 (no extra request) | GIF saved, then moved to `docs/assets/main-flow.gif` |

Rules for real LLM calls:
- Only checks 1, 2, 4, 6 and 7 may reach Gemini. Stack 2 never does.
- If an LLM check returns the fallback, it is not an app failure: wait 60 s and retry it once. If it falls back again, mark it "fallback (Gemini unavailable)" and judge only the UI behavior.

Groups (launch 1–3 in parallel, then do the last row yourself after they finish):

| Who | Stack | Checks |
| --- | --- | --- |
| browser-tester 1 | 1 (3000) | 1 with 11 (GIF), 2, 3, 4, 6 |
| browser-tester 2 | 1 (3000) | 7 (use only Graduation + Boss) |
| browser-tester 3 | 2 (3001) | 5, 8 |
| You, afterwards | 1 (3000) | 9, 10 |

Consolidate one table with every check, result and evidence. For each real failure, write a short fix plan, fix it, re-run that check and the affected automated tests.

Before committing, update `docs/ai/prompts/phase-6-manual-browser-tests.md` so its prompt section matches this prompt. Then commit fixes (if any), the GIF and the prompt file: `test: add manual end-to-end evidence`.
