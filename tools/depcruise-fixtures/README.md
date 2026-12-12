# depcruise fixtures

Deliberately broken (`violations/`) and correct (`valid/`) trees used by `tools/architecture.test.ts`
to prove every rule in `.dependency-cruiser.cjs` fires. They are excluded from lint, typecheck and
the shipped build.

- Each tree mirrors the real workspace layout, including stub `package.json` files at the root
  (devDependencies) and in `backend/` and `web/`, because dev/unlisted-dependency detection depends
  on that layout.
- Files that import an infrastructure package must keep the `imports-npm-` prefix: the test ignores
  their `not-to-unresolvable` / `not-to-unlisted` noise, since those packages may or may not be
  installed yet.
