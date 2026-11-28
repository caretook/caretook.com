# Plan: Code health 3

> Source PRD: [`plans/code-health-3-prd.md`](code-health-3-prd.md). User-story numbers (US) refer to it. Backlog items B-364, B-368, B-369, B-1055. Topic `code-health-3`. Cut at planning, as new items: the rest of B-364 (the device SQL moves and row types) to `code-health-6`; the rest of B-1055 (the writer and service sweeps, `formString`, `shouldRevalidate`, `todoService`'s upsert) to `code-health-7`; B-368's comment rewrite to `code-health-8`.

## Status

**From the user:** none yet.

**Landing mode:** run everything through (started run-through by the dispatcher, 2026-11-28).

**Wave 1** (slices 1, 3, 4, 5, 6; all on opus): landed in dev as c0cf9e6b9 through PR #365, 2026-11-28 (Codex clean; CI components green on 5c6ff934, synced recheck a flake in medicationTags.browser filed as B-1082). B-364, B-368, B-1055 done; B-369 waits on slice 2. Docs folded (data-layer, layout, loop); report filed; slice worktrees removed.

**Wave 2** (slice 2, the sync PATCH statement budget, B-369): worktree code-health-3-2 made and agent spawned on opus, 2026-11-28 (a fresh orchestrator after a restart); handed off and merged 32f8404ac; B-369 done. Measured: PATCH 7, DELETE 8, replayed DELETE 8, ten-op write 52 (the savepoint costs 2 per op). Gate: CI integration green on db507686 (run 46202647363); sync needed no merge; slice worktree removed; sync.md folded. PR #366 open, Codex clean on 61e8153c6, CI integration green on it (run 46203085953); sync.md trimmed to its budget (docs only, after the clean verdict). Next: land, report, then `risa rm code-health-3`. At its landing fold `docs/domain/sync.md` (the statement budget, why a service's savepoint inside a sync write stays) and `countStatements` (`packages/data/test/statements.ts`) into data-layer or sync; then `risa rm code-health-3` (last wave).

| Slice | Wave | State                                   | Merge into `prd/code-health-3` (slice commits) |
| ----- | ---- | --------------------------------------- | ---------------------------------------------- |
| 1     | 1    | merged 830be1981 (51acb6094, 9f7b2b524) |                                                |
| 2     | 2    | merged 32f8404ac (75e6ad184)            |                                                |
| 3     | 1    | merged 69b78c926 (f79d9a286)            |                                                |
| 4     | 1    | merged ee459b933 (2899f004b)            |                                                |
| 5     | 1    | merged b5f971f48 (333ca3357)            |                                                |
| 6     | 1    | merged 90cbbf4f3 (48a0d8472)            |                                                |

**Backlog:** claim each item when its first slice starts; `risa backlog done` it when its last slice merges.

| Item                              | Slices |
| --------------------------------- | ------ |
| B-364 device SQL guard, row types | 3      |
| B-368 plan-reference comments     | 6      |
| B-369 the COUNT, sync round trips | 1, 2   |
| B-1055 one refusal, one `invalid` | 4, 5   |

## Architectural decisions

Durable decisions every slice follows:

- **No behaviour change, no migration, no new dependency.** Every existing test passes unchanged; an error code, a refusal, an order or a result that would differ means stop and tell the orchestrator.
- **Guards list what's left.** Each guard is a unit test reading source; the files it would refuse today are listed as exceptions with a reason, and it fails when a listed file no longer needs listing (the prior art: `packages/data/src/services/serviceLayout.test.ts`). The follow-on topics empty the lists.
- **Counts are re-derived.** The PRD's _Notes_ has the planner's counts; each slice derives its own on its base.
- **Other topics' hot files stay untouched:** `packages/api/src/syncRegistry.ts`, `todoService.ts`, `entryTodoService.ts`, `timelineEntryService.ts`, `appointmentSeriesService.ts` (`contract-migrations`); `lib/medications/` and `routes/app/groups/medications/` (`med-intervals`, planned). A guard may list them; no slice edits them.
- **Comments say what the code does.** No new comment names a slice, a PRD or this plan (slice 6's guard enforces it).
- **Loops don't edit AGENTS.md or existing docs.** The orchestrator folds the docs at landing (below).

## How to run this plan

- **Waves:** (1, 3, 4, 5, 6) → (2). Slice 2's statement budget measures after slice 1's COUNT change and uses its counter.
- **Gates:** the tier the check plan proposes; no browser checks (nothing a screen does changes).
- **Shared files inside a wave:** none. Slice 1 owns `baseModel.ts` and the counter; slice 3 `libLayout.test.ts`, the device schema and the care-period files; slice 4 `lib/core/api.ts`, `lib/timeline/timeline.sync.ts` and `providers.sync.ts`; slice 5 the services guard and two services; slice 6 one new test. Slice 4's guard lists `carePeriods.sync.ts` (slice 3 edits only its reads, not its refusals).
- **Files other topics have hot:** none edited (above).
- **Docs at landing (the orchestrator):** `docs/domain/data-layer.md`: `list` counts only when it pages; the services' one `invalid` and its guard. `docs/domain/sync.md`: the statement budget, and why a service's savepoint inside a sync write stays. `docs/layout.md` or `docs/domain/components.md`: device SQL only in `*.sync.ts`, rows typed from the device schema, the shared refusals and their guards. `docs/agents/loop.md`: the comment rule landed with this plan; add that the plan-reference guard enforces it.
- **When it's done:** check that the new items in `code-health-6`, `-7` and `-8` still name what the guards list.

---

## Slice 1: `list` counts only when it pages

Stack: no · Reads: docs/domain/data-layer.md · Tests: integration · Check: packages/data/src/models/base/listCount.int.test.ts

**Backlog:** B-369. **User stories:** 8.

**What to build**

- In `packages/data/src/models/base/baseModel.ts` `list`: run the COUNT query only when `args.paginate` is given; otherwise `count` is `rows.length`. The return shape is unchanged.
- New `packages/data/test/statements.ts`: `countStatements(fn)` runs `fn` and returns its result and the number of statements sent to Postgres (through the database client's `setPoolHook`, or a spy on the pool's client queries; whichever counts statements inside transactions too). Slice 2 uses it.
- New `packages/data/src/models/base/listCount.int.test.ts` (fictional data, on a real soft-delete table): an unpaged `list` sends one statement and its `count` equals its rows; a paged one sends two and its `count` is the total match; an `update` re-read no longer sends a COUNT.

**Acceptance criteria**

- [ ] The new list-count test passes.
- [ ] The admin list tests (users, suppressions) and the service integration tests pass unchanged.
- [ ] `risa check` passes.

**Blocked by:** nothing. **Blocks:** 2.

## Slice 2: The sync PATCH statement budget

Stack: no · Reads: docs/domain/sync.md, docs/domain/data-layer.md · Tests: integration · Blocked by: 1 · Check: packages/api/src/syncStatements.int.test.ts

**Backlog:** B-369. **User stories:** 7, 9.

**What to build**

- New `packages/api/src/syncStatements.int.test.ts` with slice 1's `countStatements`: the statements one provider PATCH through the upload procedure sends, one provider DELETE, one replayed DELETE, and a ten-op write (one `write` id) of provider PATCHes. Each case pins its count as a ceiling (after slice 1: about six for one PATCH, from seven), and its failure message lists the statements it saw (the counter records their first words: `SAVEPOINT`, `select`, `update`, `RELEASE`), so a cost that creeps back is named.
- No change to the transactions: the savepoint each service's own `withTransaction` opens inside a sync write stays. The sync registry answers a replayed DELETE (and a tag DELETE, and a `nothingUpdated` update) `applied` after the service's transaction failed with `notFound`; only the savepoint keeps those replays safe. Dropping it needs its own design (a new `fixes-perf` item, filed at planning); the hand-off says what the measured statements show it would save.
- If slice 1's counter can't see a statement inside a transaction, extend slice 1's counter, not the database client.

**Acceptance criteria**

- [ ] The new statement-budget test passes, and the hand-off names each case's count and its statements.
- [ ] Every sync integration test in the API package passes unchanged.
- [ ] `risa check` passes.

**Blocked by:** 1. **Blocks:** nothing.

## Slice 3: Device rows typed from the schema, and the device SQL guard

Stack: no · Reads: docs/layout.md, docs/domain/sync.md, docs/domain/care-periods.md · Tests: unit, component · Check: apps/web/app/libLayout.test.ts

**Backlog:** B-364. **User stories:** 1, 2.

**What to build**

- In `apps/web/app/lib/sync/schema.ts`: a type helper (`DeviceRow<typeof table, "col_a" | "col_b">`, and every column when none are named) giving the snake_case row a raw query returns, each column typed and nullable as the table declares it.
- Move the reads in `apps/web/app/routes/app/groups/period/loadPeriod.ts` into `apps/web/app/lib/care-periods/carePeriods.sync.ts`, and type that module's rows with the helper (its hand-typed row types go; a computed column is added to the derived type).
- In `apps/web/app/libLayout.test.ts`: a case that scans every non-test source file under `apps/web/app/` and refuses SQL (a string or template holding `SELECT `, `INSERT INTO`, `UPDATE … SET` or `DELETE FROM`) outside device-query modules and the sync plumbing, with the files that still hold it as exceptions (each with "moves in code-health-6"), failing on a stale exception; and a case on fixture sources showing it refuses one.

**Acceptance criteria**

- [ ] The layout test passes, with the care-period loader not on its list.
- [ ] The care-period query module has no hand-typed row type; `pnpm typecheck` passes.
- [ ] The care-period page's component tests pass unchanged; `risa check` passes.

**Blocked by:** nothing. **Blocks:** nothing.

## Slice 4: One device refusal and one `canWrite`

Stack: no · Reads: docs/layout.md, docs/domain/providers.md · Tests: unit · Check: apps/web/app/lib/core/refusals.test.ts

**Backlog:** B-1055. **User stories:** 3, 5.

**What to build**

- In `apps/web/app/lib/core/api.ts`, beside `ActionResult`: `Refusal`, `refuse(error, issues?)` and `invalid(message, error)` (dotted issue paths), the shapes the writers build today.
- In `apps/web/app/lib/timeline/timeline.sync.ts`, beside `groupFor`: `canWrite(db, groupId)`; its own exported `invalid` becomes the core one (its callers keep working through it, or import from core).
- Move `apps/web/app/lib/providers/providers.sync.ts` onto them: its local `Refusal`, `refuse`, `invalid` and `canWrite` go; its messages stay.
- New `apps/web/app/lib/core/refusals.test.ts`: the helpers' shapes; and a guard that reads every device-query module under the web app's lib folder and refuses one defining its own `refuse`, `invalid` or `canWrite`, listing the rest (each with "swept in code-health-7"), failing on a stale exception.

**Acceptance criteria**

- [ ] The new refusals test passes, with the provider module not on its list.
- [ ] The provider screens' component tests pass unchanged; `risa check` passes.

**Blocked by:** nothing. **Blocks:** nothing.

## Slice 5: The services' one `invalid`

Stack: no · Reads: docs/domain/data-layer.md · Tests: unit · Check: packages/data/src/services/serviceLayout.test.ts

**Backlog:** B-1055. **User stories:** 4, 5.

**What to build**

- New `packages/data/src/services/invalid.ts`: `invalid(code, error)` taking a service's `…:invalid` error code (typed to the registered codes) and a Zod error or its issues, returning the error each service builds today (`newError({ code, meta: { issues: issuesOf(error) } })`), byte for byte.
- Move `packages/data/src/services/carePeriodService.ts` and `packages/data/src/services/providerService.ts` onto it (their local `invalid` goes).
- In `packages/data/src/services/serviceLayout.test.ts`: a second guard refusing a service that defines its own `invalid`, listing the rest (each with "swept in code-health-7", or the reason a service's differs, such as `assistantActionService`'s issue list), failing on a stale exception.

**Acceptance criteria**

- [ ] The services layout test passes, both guards.
- [ ] The care period and provider integration tests pass unchanged; `risa check` passes.

**Blocked by:** nothing. **Blocks:** nothing.

## Slice 6: The plan-reference comment guard

Stack: no · Reads: docs/agents/loop.md · Tests: unit · Check: scripts/build/planRefs.test.mjs

**Backlog:** B-368. **User stories:** 6.

**What to build**

- New `scripts/build/planRefs.test.mjs` (in the `project:unit` project, whose timeout is 20 s; if `git blame` makes it slow under `pnpm check`, move it to `project:tooling`): finds the comment lines (`//`, `/*`, `*`) in the tracked TypeScript and JavaScript files under `apps/`, `packages/` and `scripts/` that name a slice (`slice 3`, `Slice 3`) or a PRD (`… PRD` after a topic name), and fails on each one **whose line was last changed by a commit dated after a cutoff** (from `git blame --line-porcelain`, run only on the files changed against the merge base with `dev` and the uncommitted ones, so it stays fast; uncommitted lines count as new), naming the file and line and saying to describe the behaviour instead. The cutoff is a constant set to the date this slice is written (after the loop rule reached `docs/agents/loop.md`), so comments other topics wrote before then pass at their landing and nothing fails after a `dev` sync brings old ones. Without git history (a shallow clone), it skips with a note. The test file itself is skipped.
- It also prints the total count of such lines (no failure), the number the `code-health-8` sweep lowers.

**Acceptance criteria**

- [ ] The new test passes on the repository; a case on fixture lines shows what it matches (a comment naming a slice or a PRD) and what it doesn't (code, a string, "sliced"); a case on fixture blame shows a line before the cutoff passes and one after it fails.
- [ ] `risa check` passes.

**Blocked by:** nothing. **Blocks:** nothing.
