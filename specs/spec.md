# Spec: AI gift card message suggester

## Goal

A user picks an occasion and a relationship from lists or types their own, optionally picks a tone, and gets 2–3 short gift card messages in Brazilian Portuguese written by an LLM. They can ask for different ones. When the LLM fails, they still get useful messages and a clear signal that these are standard ones.

## Main flow

1. The user opens the web app on desktop or mobile. The app signs them in anonymously with Firebase Auth, with no UI for it.
2. They pick or type an occasion (e.g. birthday) and a relationship (e.g. female friend); the lists are shown in Portuguese. They optionally pick a tone (heartfelt, formal, funny).
3. They request suggestions and see a loading state.
4. They see 2–3 messages, each one copyable.
5. They can ask for different ones, and the new messages do not repeat the ones on screen.
6. If the AI is unavailable, they see standard messages with a short notice and a retry button.
7. If the request fails (invalid input, too many requests, service down), they see a clear, safe message.

## Functional requirements

### API (Firebase Cloud Function)

- FR-01: The API is a Firebase Cloud Function (2nd gen, HTTP), separate from the Next.js app.
- FR-02: `POST` to the `suggestions` function takes `{ occasion, relationship, tone?, exclude? }` and returns `{ requestId, source, suggestions }`, with `source` one of `llm`, `cache`, `fallback`, and 2–3 suggestions of 1–2 sentences, always in Brazilian Portuguese.
- FR-03: `occasion` is an id from the list `birthday`, `wedding_anniversary`, `wedding`, `graduation`, `baby_shower`, `thank_you`, `get_well`, `christmas`, `mothers_day`, `fathers_day`, `retirement`, `new_home`, or free text. `relationship` is an id from the list `female_friend`, `male_friend`, `girlfriend`, `boyfriend`, `wife`, `husband`, `mother`, `father`, `sister`, `brother`, `grandmother`, `grandfather`, `coworker`, `boss`, `female_teacher`, `male_teacher`, or free text; the gender is in the id where Portuguese needs it to agree with the recipient. Free text is trimmed and normalized, 2–50 characters: letters, spaces, hyphens and apostrophes. Ids are English; only what the user reads is Portuguese. `tone` is one of `heartfelt` (default), `formal`, `funny`. `exclude` holds up to 6 previously shown messages, up to 200 characters each. Invalid input returns 400 `INVALID_INPUT`.
- FR-04: Every request carries a Firebase ID token (anonymous user). The function verifies it with the Admin SDK and uses the uid for rate limiting. A missing or invalid token returns 401 `UNAUTHENTICATED`.
- FR-05: The function calls one LLM provider (OpenAI). The key is a Cloud Functions secret and never leaves the function.
- FR-06: User data never goes into the system prompt. Occasion, relationship, tone and excluded messages are sent as delimited JSON data in the user message.
- FR-07: The LLM output is requested as structured output and validated again in code: count, length, no placeholders, no URLs, no duplicates, and no repeat of an excluded message.
- FR-08: Every LLM call has a per-attempt timeout, and the request has a total time budget that ends before the function timeout.
- FR-09: Transient failures (timeout, 429, 5xx, network) are retried with exponential backoff and jitter, within the budget. Configuration failures (400, 401, 403) and invalid output are not retried.
- FR-10: When the LLM fails for any reason, the function returns 200 with curated Brazilian Portuguese messages and `source: "fallback"`. Raw provider errors never reach the client.
- FR-11: The first successful answer for each normalized `occasion + relationship + tone` is cached in Firestore with an expiry. A request with `exclude` skips the cache. Fallback answers are never cached. A cache read or write that fails is logged as a warning and skipped: the request goes on to the LLM, and an LLM answer is returned even when its write fails.
- FR-12: Rate limit per uid in Firestore (fixed window). When exceeded: 429 `RATE_LIMITED` with `Retry-After`, and the LLM is not called.
- FR-13: Model, temperature, max output tokens, timeouts, retries, cache TTL and rate limit come from function params, not from code.
- FR-14: Structured logs per request: request id, uid hash, source, latency, model, prompt version, tokens, estimated cost and failure kind. Never the key, never the raw token.
- FR-15: A fake LLM provider simulates success and each failure kind, so the whole flow runs without an OpenAI key.

### Web (Next.js)

- FR-16: One App Router page with occasion and relationship inputs (pick from Portuguese labels, which go as English ids, or type free text), a tone choice, a submit button, the results and a "Get different ones" action.
- FR-17: The page shows loading, success, fallback and error states, and is usable on a mobile viewport.
- FR-18: The browser calls a Next.js Route Handler with the user's ID token. The Route Handler calls the function at a configurable `SUGGESTIONS_API_URL`. The function URL and the OpenAI key never reach the browser.
- FR-19: The web app separates UI, API client and state (feature-first: api, model, hooks, ui).

### Run and tooling

- FR-20: `docker compose up` starts the Firebase Emulator Suite (Auth, Firestore, Functions) and the web app, with a `demo-` project id and no Firebase account. Only Docker is needed.
- FR-21: A prompt eval script runs a fixed set of inputs against the configured provider and reports the pass rate of the output rules per prompt version.

## Error contract

| Case | Status | Body |
|---|---|---|
| Success | 200 | `source: "llm"` or `"cache"` |
| LLM failed (any kind) | 200 | `source: "fallback"` |
| Invalid input | 400 | `INVALID_INPUT` |
| Missing or invalid token | 401 | `UNAUTHENTICATED` |
| Rate limit | 429 | `RATE_LIMITED` + `Retry-After` |
| Our own bug | 500 | `INTERNAL_ERROR`, generic message |
| Function unreachable (seen by the web app) | 502 | `INTERNAL_ERROR`, generic message |

All error bodies follow `{ error: { code, message }, requestId }`.

## Out of scope

- Real deploy (the emulator is enough; the README explains what deploy would need).
- Accounts beyond anonymous auth.
- Streaming and tool calling (a single short generation with no external data or actions).
- A second model or provider before the fallback catalog (the README describes it as a production option).
- Messages in languages other than Brazilian Portuguese.

## Acceptance

- `docker compose up`, open the app, Aniversário + Amiga (`birthday` + `female_friend`) works end-to-end with a real key.
- With the fake provider and each failure mode, the page shows the matching state.
- API tests cover the happy path, cache, exclude, each failure kind falling back, validation, auth and rate limit.
- Web tests cover the page states and the Route Handler; one Playwright test covers the main flow.
- The eval script runs and prints a pass rate.
- The README covers how to run, architecture, decisions and trade-offs, cost and caching, and how AI was used.
