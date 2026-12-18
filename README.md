# Smash Mensagens

A page that suggests three short gift-card messages. The browser never sees the Gemini key. Only the Cloud Function calls the model. If Gemini fails, the function returns three fixed lines and the page says they came from a template.

Project notes live in [docs](docs/README.md).

## How to run

Requirements: Node.js 20.

From this folder:

```bash
npm install
npm --prefix functions install
npm --prefix web install
```

`web/node_modules` is already installed in this workspace. The other two installs add the function tests and the Firebase emulators.

Optional. Put `GEMINI_API_KEY` in `functions/.secret.local` (or `functions/.env`, copied from `functions/.env.example`). The key comes from [Google AI Studio](https://aistudio.google.com). These files stay out of git. Without a key the page still returns three template lines (`source: "fallback"`). The model is `gemini-3.5-flash-lite`, which Google lists as free of charge on the no-billing tier. Restart the emulators after changing the key.

Two terminals:

```bash
npm run emulators
npm run dev
```

Open http://localhost:3000. The emulators use the demo project id `demo-smash-messages`. Nothing is created in the Firebase console, and the "not authenticated" CLI warning can be ignored. The Firestore emulator needs a JDK. This setup runs on the JDK already installed here. firebase-tools 15 will ask for JDK 21.

- Auth emulator: http://127.0.0.1:9099
- Functions emulator: http://127.0.0.1:5001
- Firestore emulator: http://127.0.0.1:8080
- Emulator UI: http://127.0.0.1:4000

The web app calls the callable `suggestMessages` in `us-central1` through the Firebase client SDK. Set `NEXT_PUBLIC_USE_EMULATORS=false` only when you point the app at a real project. Hosts can be overridden with `NEXT_PUBLIC_AUTH_EMULATOR_URL`, `NEXT_PUBLIC_FIRESTORE_EMULATOR_URL`, and `NEXT_PUBLIC_FUNCTIONS_EMULATOR_URL`.

Sign-in uses the Auth emulator, not a real Google account. Click "Entrar com Google", allow the popup, and add a test email on the emulator page.

Tests:

```bash
npm test
```

The page opens in Portuguese. Occasion and relationship start as Aniversário and Amigo(a), and the message language starts as Português. A saved interface language in the browser overrides the page language. The acceptance check is that same pair.

## Architecture

```
browser (Next.js)
  occasion, relationship, message language
        |  httpsCallable, no API key
        v
Cloud Function suggestMessages
        |  memory cache: occasion + relationship + language, 1 hour, max 100
        +-- hit (LLM lines only) --> { suggestions, source: "llm" }
        |  miss, GEMINI_API_KEY stays here
        v
Gemini 3.5 Flash-Lite
        |
        +-- 3 valid lines (<= 200 chars) --> cache, then { suggestions, source: "llm" }
        +-- timeout 8s, HTTP error, or fewer than 3 valid lines
              --> 3 fixed lines, source: "fallback" (not cached)
```

Signed-in users write to Firestore collection `messages`: `{ uid, text, occasion, relationship, createdAt }`. Rules allow each user to read, create, and delete only their own documents. Updates are rejected. Editing happens in the textarea before the save.

Layout:

- `functions/` callable, Gemini client, fallback copy, Vitest
- `web/` Next.js App Router page
- `firestore.rules` and `firebase.json` for the local emulators

UI, the callable client, and screen state live in `web/src/components`, `web/src/lib`, and `web/src/hooks`.

## Decisions

- The function input is `{ occasion, relationship, language }`. `language` is the language of the three lines (`pt`, `en`, or `es`). The original brief only named occasion and relationship. The message language is a separate control from the language of the whole page.
- A failure is an 8 second timeout, any HTTP error from Gemini (including 429 and 5xx), a missing key, or a reply that does not contain three non-empty lines of at most 200 characters. The function then returns the fixed lines. It does not mix model text with template text, so `source` stays honest. The client shows an error only when the callable itself cannot be reached. A fallback response is a success with a notice.
- Invalid ids are rejected with `invalid-argument`. The page only sends ids from the lists, so a person using the form does not see that error.
- Occasions and relationships are fixed lists (birthday through thank-you, friend through colleague). The acceptance pair is birthday + friend.
- The 200 character limit is enforced in the model prompt, the fallback check, the textarea, and the Firestore rules.
- The person can edit a suggestion before saving it, and can delete a saved message.
- Repeated requests for the same occasion, relationship, and language reuse an in-memory cache for one hour, capped at 100 entries. The key is those three fields, lowercased and trimmed. Only a real model reply is stored. A fallback is never stored, so the next request tries Gemini again. Each running instance keeps its own map, and the map is empty after a restart or a cold start. A 429 from the free tier falls through to the template and is not cached.
- Each IP can call `suggestMessages` 20 times in five minutes. The count includes cache hits. The 21st call returns `resource-exhausted` and does not call Gemini. The page then asks the person to wait. The buckets live in memory on that instance, so a restart clears them and another instance has its own count. The address is the socket IP. A forwarded header is used only when that address is missing.
- The page talks to the function directly. A Next.js route was not added, because that would be a second server hop and the Firebase callable already keeps the key off the browser.

## How I would do this in production

- Create a real Firebase project, enable Google sign-in, deploy the function, the rules, and the indexes, and store `GEMINI_API_KEY` in Secret Manager. The emulator login is a fake account picker. Real Google sign-in needs the OAuth client from the Firebase console.
- Replace the in-memory map with Firestore or Redis so every instance shares one cache and a restart does not wipe it. Keep a short TTL and skip fallback rows. A refresh control can bypass the cache when the lines should vary.
- Share the IP buckets across instances (Firestore or Redis) and add a second limit per signed-in user. The free Gemini tier is already rate-limited.
- Keep the three languages as a small dictionary. More locales would move into message catalogs. The original spec left i18n out of scope. The product decision was to ship Portuguese, English, and Spanish for the page and for the generated lines.
- Payments stay out. A paid tier would gate saves or longer lines behind Firebase Auth custom claims, not in this page.

## How AI was used

Grok was used as a pair on this solution. The product choices were set first: Gemini's free tier, the occasion and relationship lists, an emulator instead of a cloud project, always three lines, a visible fallback notice, edit-before-save, delete, a 200 character limit, and Portuguese, English, and Spanish for both the interface and the message. Grok implemented the function, the rules, the page, and the Vitest fallback tests from that plan. The fallback copy, the failure rules, and the decision to keep the key only in the function were reviewed against the spec rather than accepted as generated.

---

# Technical Test — Full Stack Developer AI-First

**Role:** Full Stack Developer AI-First  
**Estimated time:** 4–6 hours  
**Stack:** TypeScript/Node.js, Next.js (App Router)/React, Firebase (Firestore, Cloud Functions, Auth)

---

## About this test

This test evaluates your ability to design and implement a small feature that uses an **LLM (Large Language Model)** to suggest personalized gift card messages. We are interested in your architectural choices, error handling, and how you document trade-offs—not only in “making the API call work.” You will build a **backend service** and a **Next.js web app** that consumes it.

---

## Objective

Build an **AI-powered gift card message suggester**:

1. **Backend (Node.js/TypeScript):** An API that receives **occasion** (e.g. birthday, wedding, thank you) and **relationship** (e.g. friend, colleague, parent) and returns **2–3 short message suggestions** (e.g. 1–2 sentences each) generated by an LLM.
2. **Frontend (Next.js/React/TypeScript):** A simple page where the user can choose or type occasion and relationship, request suggestions, and see the results (with loading and error states).

You must also handle **failure of the LLM API** (e.g. timeout, 429, 5xx) with a clear fallback and document your decisions.

### Overview

The diagram below summarizes the flow: the user enters occasion and relationship in the Next.js app; the app calls your Node.js API; the API calls the LLM and returns 2–3 suggestions. When the LLM fails, the backend should return a safe fallback instead of an error stack.

![Message suggester flow: Next.js app (occasion, relationship) → Node.js API → LLM; fallback path when LLM fails](assets/message-suggester-flow.png)

---

## Prerequisites

- **Node.js** v20+
- **LLM API access:** OpenAI API key **or** Google AI (Vertex AI / Gemini) API key—you choose one. Use a single model (e.g. GPT-4o-mini, or Gemini Flash) to keep cost and latency reasonable.
- **Git** and a **GitHub** account

---

## Detailed requirements

### 1. Backend (Node.js / TypeScript)

- **Separate service**
  - Build the backend as its own service (e.g. Express, Fastify or a Firebase Cloud Function), not inside the Next.js app.
- **API contract**
  - Input: `occasion` and `relationship`. Output: 2–3 short message suggestions suitable for a gift card. You choose the HTTP method, request/response format, and document it.
- **LLM integration**
  - Call one LLM provider (OpenAI or Google AI). How you structure the prompt and handle the model output is up to you. The LLM API key must never reach the browser.
- **Error handling and fallback**
  - When the LLM API fails, the backend must not expose raw errors to the client. Document in your README what you consider a failure, how you respond to the client, and why.
- **Rate limiting (optional)**
  - If you implement it, document the limit and the behavior when it is exceeded.
- **Cost and caching**
  - In your README, describe how you would reduce cost in production and whether you implemented any caching in this test (and why or why not).

### 2. Frontend (Next.js / React / TypeScript)

- One main page, built with the **App Router**: inputs for occasion and relationship, a way to request suggestions, and display of the results. At least one flow (e.g. Birthday + Friend) must work end-to-end.
- Handle loading, success, and error states so the user always has clear feedback.
- The page must be usable on a mobile viewport.
- The app must call your backend; the base URL should be configurable. Whether the browser calls the backend directly or through Next.js (a Route Handler or a Server Action) is your choice—explain it in your README. Your README must also explain how to run backend and app and which URL to use.
- Organize the project so that UI, API client, and state are clearly separated. We expect readable, maintainable code.
- Styling is up to you. Our stack is Tailwind + shadcn/ui, but it is not required.


### 3. Documentation (in your fork's README)

Your fork's README must include: how to run the project (backend and app), a short description of the architecture (a diagram is encouraged), your decisions and trade-offs (errors, rate limiting, cost/caching), and—if you used an AI assistant—how you used it and what you implemented or decided yourself.


### 4. Tests (optional but valued)

- **Backend:** at least one test that covers the fallback path when the LLM fails. More tests (happy path, rate limiting) are a plus.
- **Frontend:** component tests for the main page (e.g. Vitest + Testing Library) or an end-to-end test of the main flow (e.g. Playwright) are a plus.

---

## How to run this test

1. **Fork** this repository to your own GitHub account.
2. **Clone** your fork locally.
3. **Create a branch** (e.g. `candidate/jane-doe` or `solution/fullstack-test`).
4. **Implement** the backend and the Next.js app according to the requirements above. You can place them in two folders at the root of your fork (e.g. `backend/` and `web/`), or in a structure you prefer—document it in the README.
5. **Document** everything in your fork’s README as specified in the “Documentation” section.
6. **Open a Pull Request** from your branch to the **original repository’s `main`** (or `master`) branch. The PR description can be short (e.g. “Full stack dev test – AI message suggester”); we will use the PR and the code in your fork for evaluation.

If the original repo does not allow PRs from forks, send the link to your **fork** (with the branch) instead, and we will review the code there.

---

## What we evaluate

- **Correctness:** Does the flow work end-to-end (inputs → backend → LLM → suggestions → displayed in the Next.js app)?
- **Error handling:** Graceful handling of LLM failures and clear, safe responses.
- **Code quality:** Readable, structured code; sensible naming and separation of concerns.
- **Documentation:** Clear run instructions, architecture, and explained trade-offs.
- **Design:** Reasonable API design, prompt design, and user feedback (loading/error/success).
- **Transparency:** Clear description of how you used AI tools during the test.

We do **not** require a deployed URL; local run instructions are enough.

---

## Issues and questions

If anything is unclear, open an **Issue** in this repository and we will reply as soon as possible. Please do not fork and submit a solution before clarifying critical doubts.

Good luck.
