# Phase 2 — Seams

Session setup: `/clear` · `/rename phase-2` · `/model sonnet` · `/effort medium`

---

Read @SPEC.md (§4, §5, §7.1, §9, §11.2) and @CLAUDE.md. Build only the shared seams that let four areas be implemented in parallel next phase. No business logic beyond what is listed here.

1. `contracts/`: request schema with the D8 rules (normalization + 2–50 chars + allowed characters), 200 response schema (`suggestions`, `source`, optional `category`, `requestId`), error schema, error codes, occasion catalog keys. Tests for valid and invalid requests (SPEC §14 first row).
2. `backend/src/domain/`: types `Occasion`, `Relationship`, `Message`, `SuggestionResult`, the `Result` type and the `LlmFailure` union exactly as SPEC §7.1. No implementations of rules or catalog yet.
3. `backend/src/application/ports/`: `LlmProvider`, `SuggestionPool`, `Clock`, `RandomSource`, `Logger` as in SPEC §5.
4. `backend/src/application/generate-suggestions.ts`: exported function/class signature and input/output types only; body throws `not implemented`.
5. Test helpers in `backend/test/helpers/`: fake `LlmProvider` (scriptable results per call), in-memory `SuggestionPool`, fake `Clock`, seeded `RandomSource`, silent `Logger`.
6. `web/src/features/suggestions/model/state.ts`: state and action types of the state machine (idle, loading, success, fallback, error) with no reducer logic yet; `presets.ts` with the chip lists from SPEC §11.3.

Done when `npm run typecheck && npm test` pass (show the output). Commit: `feat: add shared contract, domain types, ports and test helpers`.
