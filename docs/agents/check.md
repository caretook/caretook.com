<!-- Caretook's steps for Risa's check skill: `risa doc check` prints both. -->

- **Node 24** in every shell: `source ~/.nvm/nvm.sh && nvm use`.
- **With no stack, never run `pnpm datastore:*:test`:** it hits the main checkout's test project. Integration tests use your own database on the shared test Postgres (`risa test-db`), made on first use.
- **Screens get component tests.** Only a flow across devices, sync, the server or a production build gets a browser check; roles, filters and pure logic get unit tests.
- **Each kept test catches a real bug no other test does.** No wording, class-name or wall-clock assertions; wait on state, never a sleep; all data is fictional.
- **A screen, check or shared module added, moved or deleted:** change its rule in `scripts/project/check-areas.d/` in the same commit (a new check also adds its line to `scripts/project/checks`).
- **A branch that lands by `risa check-and-land`** (a builder's, a hotfix's) runs here only the test files the change touches or that import what changed, and ESLint and Prettier on the changed files. `pnpm check` and the whole component suite are GitHub's, at every landing call.
- **A slice or quick check** (`risa check`) runs, of the unit tests, those near its diff: every one that reads files (about 100, half a minute), its own, and the nearest 200 related by import (`scripts/project/unit-pick.mjs`; `CARETOOK_CHECK_UNIT_BOUND`). GitHub runs them all at a landing.
- **The whole unit set, a choice and never required:** a builder may run it once before its first landing call, not again at each try: `risa lease run --expect 240 -- pnpm exec vitest run --project '*:unit'`.
- **Heavier work** (a folder of browser tests, a whole-repo typecheck or lint, films, app builds) goes through the queue: `risa lease run --expect <s> -- <command>`; `risa job start` does this itself, films aside.
- **A timeout in a test you didn't touch:** run its file alone 3 times. All pass: load, rerun. One fails: likely a read before render; use `found()` or `expect.poll`, not a longer wait.
- **Browser checks:** what `--changed` names, never `--suite` unasked.

More: [loop](loop.md), _Tests_ and _Browser checks_ (`risa doc loop Tests`).

## Picture checks

When every changed file is an SVG, PNG, JPG or WebP, or in `docs/brand/`, these stand in for `pnpm check`:

- `pnpm exec prettier --check --ignore-unknown <files>`
- `pnpm exec vitest run apps/web/app/components/brand apps/web/app/routes/marketing`
