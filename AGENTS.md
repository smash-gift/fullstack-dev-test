# AGENTS.md

Rules every agent follows in this repository. `specs/plan.md` has the details.

## Projects

- `gift-message-api` and `gift-message-app` are independent npm projects.
  Each has its own dependencies, lockfile, `tsconfig.json` and Prettier, and
  neither imports code from outside its own folder.

## Contract

- There is no shared contract package. The API declares the HTTP contract
  with Zod in `src/modules/suggestions/http/contract.ts`, and the app declares
  its own copy
  in `features/gift-message/model/`.
- `specs/spec.md` is the reference. A contract change updates `spec.md` and
  both sides in the same task, by hand.

## API (`gift-message-api`)

- Modular and hexagonal: `src/modules/<module>/{domain, application, infra,
  http}`, plus `src/shared/` and `src/config/`.
- `domain` and `application` never import Firebase, OpenAI or `infra`. Ports
  live in `application/ports/`, adapters in `infra/`, and `http/` only wires
  HTTP to the use case.
- A module imports `shared/` and another module's ports, domain types and
  errors, never its `infra`. `shared/` never imports a module.
- `config/`, `composition-root.ts` and `index.ts` (which registers the Cloud
  Functions) build and wire everything by hand, with no DI container. Modules
  never import them.
- One concept per file, named by suffix: `.use-case.ts`, `.port.ts`,
  `.types.ts`, `.error.ts` or `.errors.ts`, `.mapper.ts`, `.handler.ts`,
  `.module.ts`. Exported types go in a `.types.ts`; a port keeps the types of
  its methods, and an errors file its codes. Private helpers stay in the file
  that uses them.
- Functions stay short and do one thing.

## App (`gift-message-app`)

- Feature-first: `features/<domain>/{api, model, hooks, ui}`. `model` holds
  the contract, the types and the rules (validation, mapping), as in
  Feature-Sliced Design.
- Imports: `app` imports features, shared and infra (Route Handlers wire the
  server's infra). Features import shared and infra, never other features.
  Shared and infra never import features.
- The UI has no business logic. A container component holds the logic and a
  view component renders. Keep components small (about 150 lines).
- Server state goes only through React Query. Components never call `fetch`.
- Hooks are named `use-<domain>-query`, `use-<domain>-mutation` and
  `use-<screen>-state`.
- The api layer only does HTTP and returns typed DTOs. Validation and mapping
  live in `model`.
- shadcn/ui files in `components/ui` are primitives: no app logic in them.

## Forbidden

- `any`.
- `eslint-disable` without a reason next to it.
- `console.log` outside the loggers.
- Secrets in the client.
- Stack traces in responses.

## Done

A change is done when `npm run lint`, `npm run typecheck` and `npm run test`
pass in every project it touches. A script a project does not define yet is
skipped. The Stop hook runs them in each project the same way.
