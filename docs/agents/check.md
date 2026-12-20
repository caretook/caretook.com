<!-- Caretook's steps for Risa's check skill: `risa doc check` prints both. -->

- **Node 24** in every shell: `source ~/.nvm/nvm.sh && nvm use`.
- **With no stack, never run `pnpm datastore:*:test`:** it hits the main checkout's test project. Integration tests use your own database on the shared test Postgres (`risa test-db`), made on first use.
- **Screens get component tests.** Only a flow across devices, sync, the server or a production build gets a browser check; roles, filters and pure logic get unit tests.
- **Each kept test catches a real bug no other test does.** No wording, class-name or wall-clock assertions; wait on state, never a sleep; all data is fictional.
- **A screen, check or shared module added, moved or deleted:** change its rule in `scripts/project/check-areas.d/` in the same commit (a new check also adds its line to `scripts/project/checks`).
- **A builder whose topic changes controls other screens share** runs the whole component suite once, just before its landing, besides the tests its part names: `risa job run --label "component suite" -- risa lease run --expect 700 -- pnpm test:components`, in the background (about 11 minutes).
- **A timeout in a test you didn't touch:** run its file alone 3 times. All pass: load, rerun. One fails: likely a read before render; use `found()` or `expect.poll`, not a longer wait.
- **Browser checks:** what `--changed` names, never `--suite` unasked.

More: [loop](loop.md), _Tests_ and _Browser checks_ (`risa doc loop Tests`).
