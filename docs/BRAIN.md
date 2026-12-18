# BRAIN.md — Project memory

> Keep this file updated whenever a decision changes, a feature lands, or the status moves. It is the shared memory for Karen and any AI assistant working on this repo.

## 1. Challenge summary

Smash full-stack dev test (fork of `smash-gift/fullstack-dev-test`). Build an **AI gift-card message suggester**: the user picks an `occasion` and a `relationship` and gets short message suggestions back.

- Branch: `solution/fullstack-test`
- Delivery: push the branch and open a PR titled **"Teste de desenvolvimento full stack – Sugestor de mensagens com IA"**.
- Do **not** commit or push unless Karen asks.

## 2. Requirements checklist

Backend
- [x] Separate service: Firebase Cloud Function (onCall, TypeScript) in `functions/`
- [x] Input `occasion`, `relationship`; output 2–3 short suggestions (implementation returns exactly 3)
- [x] LLM call: Gemini (`gemini-3.5-flash-lite`) via REST; key stays server-side
- [x] Fallback when the LLM fails (8s timeout, HTTP errors incl. 429/5xx, missing key, fewer than 3 valid lines)
- [x] Invalid input rejected with HttpsError `invalid-argument`
- [x] Rate limit: 20 calls per IP per 5 minutes, in memory, `resource-exhausted` past the limit
- [x] In-memory suggestion cache (TTL 1 hour, max 100, LLM rows only) and cost/cache notes in the README

Frontend
- [x] Next.js App Router page in `web/`, inputs for occasion and relationship, suggestions displayed
- [x] Loading, success and error states
- [ ] Mobile viewport check (verify manually)
- [x] Configurable backend target (emulator URLs via env vars, defaults to local emulators)
- [x] UI / API client / state separated (`components`, `lib`, `hooks`)
- [x] Tailwind + shadcn/ui

Docs and tests
- [x] README: how to run, architecture (ASCII diagram), decisions, failure handling, cost/cache, AI usage
- [ ] README: Mermaid diagram (currently ASCII only)
- [x] Vitest backend tests incl. fallback path, suggestion cache, IP limit, and a call that omits `language` (19 tests)
- [ ] Frontend tests (Vitest + Testing Library or Playwright) — optional, not present
- [ ] Push + PR — only when Karen asks

Extras (optional): Auth emulator Google sign-in [x], Firestore saved messages + rules [x], PostHog [ ].

## 3. Architecture decisions

| Decision | Reason |
| --- | --- |
| Backend as Firebase Function `suggestMessages` (onCall, v2) | Separate service from Next.js; the key never reaches the browser; callable SDK handles the protocol. |
| Gemini 3.5 Flash-Lite via REST `fetch` | Free tier, low latency; no extra SDK dependency. |
| Static fallback, never mixed with model text | Client always gets a usable result; `source` stays honest ("llm" or "fallback"). |
| In-memory cache, 1 hour, max 100, LLM only | Avoids repeat Gemini calls for the same occasion, relationship, and language. No new library. Fallback is never stored. Each instance has its own map, dropped on restart. Production would use Firestore or Redis. |
| 20 requests per IP per 5 minutes, in memory | Stops one address from looping the callable. Cache hits count. Over the limit the function returns `resource-exhausted` and skips Gemini. Each instance has its own buckets. |
| 8s timeout via `AbortSignal.timeout` + timer | Fail fast instead of hanging the UI. |
| Fixed id lists for occasions, relationships, languages | Input validation is a whitelist; Firestore rules reuse the same ids. |
| Optional request field `language` (`pt` / `en` / `es`, default `pt`) | Suggestions in Portuguese, English, or Spanish. A call that omits the field still matches the original brief and uses Portuguese. |
| Browser calls the function directly with `httpsCallable` | No extra Next.js hop; key still stays in the function. |
| Secret loaded from `functions/.secret.local` (or `functions/.env`) by `src/env.ts` | Simple local setup. Note: `defineSecret` is **not** used in the current code. |
| Local emulators with demo project `demo-smash-messages` | No real Firebase project needed. |
| Auth (emulator) + Firestore saved messages | Optional extras from the original project. |

## 4. Folder structure

```
.
├── README.md              # solution docs (added above the original test README)
├── AGENTS.md              # rules for AI assistants (stays at the root)
├── docs/
│   ├── README.md          # index of this folder
│   ├── SPEC.md            # mini-project spec (pt-BR)
│   └── BRAIN.md           # this file
├── package.json           # root scripts: test, emulators, dev
├── firebase.json          # functions + firestore + emulators config
├── .firebaserc            # demo-smash-messages
├── firestore.rules        # per-user messages rules
├── firestore.indexes.json
├── functions/
│   ├── .env.example       # GEMINI_API_KEY= (name only)
│   ├── .secret.local      # local secret, gitignored
│   ├── src/
│   │   ├── index.ts       # onCall suggestMessages, error mapping
│   │   ├── suggest.ts     # validation, prompt, timeout, cache, fallback logic
│   │   ├── cache.ts       # in-memory suggestion cache (TTL 1h, max 100)
│   │   ├── rate-limit.ts  # 20 calls per IP per 5 minutes
│   │   ├── gemini.ts      # Gemini REST client and response parsing
│   │   ├── fallback.ts    # fixed template messages
│   │   ├── catalog.ts     # occasion/relationship/language ids and labels
│   │   ├── env.ts         # loads .secret.local / .env
│   │   └── *.test.ts      # Vitest
│   └── lib/               # tsc output, gitignored
└── web/
    ├── AGENTS.md          # auto-generated by Next.js, leave as is
    └── src/
        ├── app/           # layout.tsx, page.tsx
        ├── components/    # suggester.tsx, ui/ (shadcn)
        ├── hooks/         # use-auth.ts, use-saved-messages.ts
        └── lib/           # firebase.ts, suggest-client.ts, options.ts, messages.ts, i18n.tsx
```

## 5. API contract

Callable: `suggestMessages` (region `us-central1`).

Request (`request.data`):
```json
{ "occasion": "birthday", "relationship": "friend", "language": "pt" }
```
`occasion` and `relationship` must be ids from the fixed lists. `language` is optional. When it is omitted, the function uses `pt`. When it is sent, it must be `pt`, `en`, or `es`.

Response:
```json
{ "suggestions": ["...", "...", "..."], "source": "llm" }
```
`suggestions` is exactly three valid lines. `source` is `"llm"` or `"fallback"`.

Errors: invalid ids → HttpsError `invalid-argument`; unexpected errors → `internal` with a generic message. LLM failures are **not** errors: they return `source: "fallback"`. A model reply is stored in the in-memory cache for 1 hour. Fallback replies are not stored. Each IP may call the function 20 times every 5 minutes.

The page still sends `language`. A body with only `{ occasion, relationship }` uses Portuguese. `docs/SPEC.md` describes that contract.

## 6. Env vars and secrets (names only)

- `GEMINI_API_KEY` — in `functions/.secret.local` (or `functions/.env`), gitignored. `functions/.env.example` holds the name only.
- Web (optional, defaults work locally): `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_APP_ID`, `NEXT_PUBLIC_USE_EMULATORS`, `NEXT_PUBLIC_FUNCTIONS_EMULATOR_URL`, `NEXT_PUBLIC_AUTH_EMULATOR_URL`, `NEXT_PUBLIC_FIRESTORE_EMULATOR_URL` — in `web/.env.local`, gitignored by `web/.gitignore`.
- Never commit or paste secret values.

## 7. How to run locally

```bash
npm install
npm --prefix functions install
npm --prefix web install

# terminal 1
npm run emulators
# terminal 2
npm run dev
```
Open http://localhost:3000. Emulator UI: http://127.0.0.1:4000. Functions: 5001, Auth: 9099, Firestore: 8080 (Firestore emulator needs a JDK).

Tests: `npm test` (runs the functions Vitest suite).
Functions typecheck: `npm --prefix functions run build`.
Web: `npm --prefix web run lint`, `npm --prefix web run build`.

## 8. Current status (2026-12-18)

Default UI language is Portuguese (`pt`). The HTML root is `lang="pt-BR"`. A saved choice in `localStorage` (`smash-ui-locale`) still wins. The old key `smash-ui-language` is ignored, so a browser that saved English during testing opens in Portuguese. Language names in the header menu follow the current UI language (Português, Inglês, Espanhol). The message-language select also opens on Portuguese.

Done
- `functions/` implemented: callable, validation, Gemini client, timeout, fallback, local secret loader.
- Vitest: 19 tests passing (fallback on timeout/429/5xx, invalid input, omitted `language` defaults to `pt`, env loader, model parsing, cache hit, 1-hour TTL expiry, fallback not stored, natural fallback copy, IP limit).
- Functions `tsc` build passes.
- `web/` implemented: suggester page, shadcn components, Firebase client, callable client, Auth + saved messages hooks, i18n. Web lint and `tsc --noEmit` pass.
- Suggestion save buttons follow the signed-in Firebase uid (2026-12-17). Switching accounts without a reload shows Salvar / Save again. The suggestion text stays. A save that finishes after the switch updates only the account that started it.
- Page layout (2026-12-17): language and account icons are matching 36px circles on one row in a 48px sticky header. Saved messages live in that menu, not on the page. From the tablet breakpoint the column beside the form fills the width under the purple banner. Before any suggestions that column is a dashed empty card. Phones do not show that card. Suggestion cards use the full column, three across from the desktop breakpoint, under a quiet "Suggestions" heading. Each card has Copy next to Save. A signed-out user sees one sign-in line under that heading. A fallback result shows a muted status line there too.
- Banner subtitle (2026-12-17): `appSubtitle` follows the UI language. English: "The right words for any gift card, in seconds." Portuguese: "As palavras certas pro seu cartão-presente, em segundos." Spanish: "Las palabras perfectas para tu tarjeta regalo, en segundos." `metadata.description` in `web/src/app/layout.tsx` is "Três sugestões curtas de mensagem para um gift card." and only feeds the HTML meta tag.
- Firestore rules and emulator config present.
- README has solution section (run, architecture, decisions, production, AI usage).
- Project memory and the mini spec live in `docs/` (2026-12-18). `README.md`, `AGENTS.md`, and `web/AGENTS.md` stay where GitHub, assistants, and Next.js read them.
- Root `.gitignore` covers `node_modules/`, `functions/lib/`, `functions/.secret.local`, `functions/.env`, `functions/.env.local`, `.env*.local`, logs.
- Nothing committed: all work is uncommitted on `solution/fullstack-test`.

2026-12-18
- `BRAIN.md` and `SPEC.md` live in `docs/`. `README.md` and `AGENTS.md` stay at the repo root. `web/AGENTS.md` stays in `web/` because Next.js rewrites it.
- Suggestion cache is in memory for 1 hour, max 100, LLM rows only. It was briefly 5 minutes, then put back.
- `suggestMessages` allows 20 calls per IP in 5 minutes and returns `resource-exhausted` after that. The page shows a wait message. Cache hits count. Buckets are per instance.
- Prompt-injection review, no code change. The callable only accepts occasion, relationship, and language ids from the fixed lists. `buildPrompt` interpolates the server labels for those ids. Extra request text is ignored, and text glued onto an id fails validation before Gemini is called. The model has no tools. A free-text field concatenated into that same prompt would be read as an instruction.
- `enforceAppCheck` was turned on, then removed. The demo project cannot issue an App Check token, and the functions emulator does not verify one with Google. With enforcement on, every local Suggest click failed and the page showed "Não consegui falar com o serviço de sugestões." That sentence means the callable itself failed. A Gemini failure still returns three template lines and the fallback notice. The IP limit has its own wait sentence.
- Save uses the occasion and relationship from the request that produced the visible suggestions. The form selects stay disabled while a suggest call is in flight, and an older response does not replace a newer one. `language` may be omitted and then defaults to `pt`.

Todo
- Add a Mermaid diagram to the README (optional ASCII stays).
- Suggest, save, and delete were exercised as Birthday + Friend. The default screen now shows Aniversário + Amigo(a) + Português; that pair was not submitted again.
- Optional: frontend tests.
- Push and open the PR — only when Karen asks.

## 9. Decision log

- **2026-12-16** — Created `BRAIN.md` and `AGENTS.md`. Added `.env*.local` to the root `.gitignore`. No commits made (Karen: "nao faça commit").
- **2026-12-16** — Recorded that the secret is loaded from `functions/.secret.local` by `functions/src/env.ts` rather than `defineSecret`.
- **2026-12-16** — Added an in-memory suggestion cache in `functions/src/cache.ts`: key is occasion + relationship + language (trimmed, lowercased), TTL 1 hour, max 100, LLM replies only. Fallback is not stored. The API response shape is unchanged. Production note in the README: Firestore or Redis, because this map is per instance and dies on restart.
- **2026-12-17** — Fallback copy is a card note. Each occasion has a short wish (`Happy Birthday`, `Parabéns pelo Casamento`, `Um Agradecimento sincero`) and the relationship sits inside the sentence. The old lines led with the raw labels (`Friend: Birthday.`). The prompt asks the model for the same shape. The response contract is unchanged.
- **2026-12-17** — Banner subtitle, no commit. Editing `description` in `web/src/app/layout.tsx` does not change the purple banner. That field is `metadata.description` and becomes `<meta name="description">` only. The sentence on the banner is `appSubtitle` in `web/src/lib/i18n.tsx`, chosen by the language icon. Karen asked for one sentence in every language, so pt, en, and es now all use "As palavras certas pro seu cartão-presente, em segundos." The local page HTML already includes that line.
- **2026-12-17** — Compact UI pass on `web/`, no commit and no API change. Kept shadcn, Smash purple, Rubik, and Inter.
  - Language and account controls sit on one `flex-nowrap` row. The header is a fixed 48px bar, and both icons are 36px, so the row does not wrap on a phone.
  - Each suggestion card has an outline Copy button beside Save. It copies the current textarea text and the label becomes Copied! / Copiado! / ¡Copiado! for 2 seconds.
  - The card textarea is `resize-none` and its height follows the text, so the empty rows are gone.
  - On small screens the purple banner, the form card, and the gap above the results are shorter, so the first suggestion starts higher.
  - The results block has a muted "Suggestions" title. The fallback notice moved from a banner above the form into a one-line status under that title.
  - Chrome at 390px rendered the header at 49px with the language and account icons on one row (`flex-nowrap`), inside the viewport. Lint and `next build` passed.
- **2026-12-17** — Layout pass on `web/`, no commit. Kept shadcn and the Smash purple, Rubik, and Inter. Did not change the API contract.
  - Account control is a 36px user icon directly under the 44px language icon. Both sit in the sticky header, not fixed over the hero (a fixed icon covered the purple banner, especially on a phone).
  - Signed out, the icon starts Google sign-in. Signed in, it opens a popover (`web/src/components/ui/popover.tsx`) with the email, saved messages, delete, and sign out. The saved-message list was removed from the main page. `web/src/components/suggester.tsx` is the only other file that changed for this.
  - Suggestion cards are shorter (`size="sm"`, smaller type, count and Save on one row). They stay in one column up to `max-w-xl`, and three columns inside `max-w-3xl` from the desktop breakpoint, so they no longer stretch across the shell.
  - Checks: `npm test` (15), `npm --prefix functions run build`, `npm --prefix web run lint`, `npm --prefix web exec` tsc. Chrome against the local app and emulators: desktop and 390px, icon clears the banner, Birthday + Friend returns three notes, emulator sign-in opens the menu, save shows the note there, delete removes it from Firestore.
- **2026-12-17** — Desktop column pass on `web/`, no commit and no API change. Kept shadcn, Smash purple, Rubik, and Inter.
  - Before suggestions, the right column (from the 744px tablet breakpoint) is a soft dashed card with a small gift icon and `emptyHint`. Its right edge meets the purple banner. Below 744px that card is `display: none`, so the phone layout stays stacked and empty.
  - Suggestion cards drop the `max-w-xl` / `max-w-3xl` cap from the tablet breakpoint (`tablet:flex-1`) so the three-column grid meets the banner's right edge. One column remains below the desktop breakpoint.
  - "Sign in to save" is a single muted line under the Suggestions heading when auth is ready and nobody is signed in. It is no longer repeated inside each card.
  - `appSubtitle` is translated per language. The earlier "same Portuguese sentence in en and es" choice is replaced.
  - The language trigger and the account button share one 36px `rounded-full` class. The select's small radius is overridden so both stay circles.
  - Checks: `npm test` (15), `npm --prefix functions run build`, `npm --prefix web run lint`, `npm --prefix web run build`. Headless Chrome at 1440px: the empty card and the third suggestion card both end at the banner's right edge (1408px), and the two header buttons are both 36px circles. At 390px the empty card is `display: none`, the three notes stack, and the sign-in line appears once. Subtitles and the empty hint match en, pt, and es.
- **2026-12-17** — Saved-button state follows the signed-in account, no commit and no API change. `web/src/components/suggester.tsx` keeps save, saving, save-error, and delete-in-progress state in a map keyed by Firebase uid. Switching accounts without a reload reads the new uid's entry, so a suggestion button that said Salva / Saved for the previous account shows Salvar / Save again. A save that finishes after the switch updates only the account that started it. The suggestion text stays on the page.
- **2026-12-17** — Default screen language is Portuguese, no commit and no API change. `web/src/lib/i18n.tsx` falls back to `pt` on the server and when `smash-ui-locale` is empty. The previous key `smash-ui-language` is ignored. `web/src/app/layout.tsx` uses `lang="pt-BR"`. The message-language field in `web/src/components/suggester.tsx` starts on `pt`. The header language menu uses the current UI's names, so Portuguese shows Inglês rather than English. A stored `en` or `es` choice under the new key still applies.
- **2026-12-17** — Checks for that default: `npm test` (15), functions build, web lint, web `tsc --noEmit`. Headless Chrome with an empty profile, desktop and 390px: title "Smash Mensagens", subtitle in Portuguese, occasion Aniversário, relationship Amigo(a), message language Português, button Sugerir, `lang="pt-BR"`.
- **2026-12-18** — `BRAIN.md` and `SPEC.md` moved to `docs/`. No commit and no API change. `README.md` stays at the root because the test asks for the runbook there. `AGENTS.md` stays at the root because assistants load it from there. `web/AGENTS.md` stays in `web/` because Next.js rewrites that file. `web/README.md` stays with the Next.js app.
- **2026-12-18** — Suggestion cache TTL is 5 minutes, still in memory, max 100, LLM rows only. `suggestMessages` allows 20 calls per IP in that same window and answers `resource-exhausted` after that. The response shape for a successful call is unchanged. The page shows a wait message for that error. No commit.
- **2026-12-18** — Suggestion cache TTL is back to 1 hour. The IP limit stays at 20 calls per 5 minutes. No commit.
- **2026-12-18** — Removed `enforceAppCheck` from `suggestMessages`. The demo project has no App Check backend, so the enforced check rejected every local call. The functions emulator also skips token verification, so a local token would not be a real attestation. The IP limit stays. No commit.
- **2026-12-18** — Prompt-injection review, no code change and no commit. Closed id lists in `functions/src/catalog.ts` and `parseInput` stop caller text from reaching `buildPrompt`. Labels come from the server maps. A string appended to an id is rejected as `invalid-argument`. Model output stays three plain strings of at most 200 characters and is not sent back into the prompt.
- **2026-12-18** — `language` is optional on `suggestMessages`. A body that omits it uses `pt`. An unknown language is still `invalid-argument`. Saving a suggestion writes the occasion and relationship from the request that produced those lines. Each suggest call keeps an id, so an older response does not replace a newer one, and the three form selects stay disabled while the call is in flight. `web/src/lib/firebase.ts` reads the emulator `NEXT_PUBLIC_*` URLs as static properties so Next.js can inline them. `docs/SPEC.md` now records the optional language, the three valid lines, the 1-hour LLM-only cache, and the 20 calls per IP per 5 minutes. The machine-specific install sentence was removed from the README. No commit.
