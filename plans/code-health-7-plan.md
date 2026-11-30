# Plan: Code health 7

> Source PRD: [`plans/code-health-7-prd.md`](code-health-7-prd.md). User-story numbers (US) refer to it. Backlog items B-1076, B-1079. Topic `code-health-7`. Cut at planning: B-1077 to `code-health-11`, B-1078 to `code-health-10`, the medications files to B-1088 in `code-health-9` (after `med-intervals`).

## Status

**From the user:** the opt-in "wrote nothing" marker for `createIfAbsent` (ask a459, 2026-11-28).

**Landing mode:** run everything through (2026-11-29, dispatcher-started run-through). The planning hold was lifted before the start.

**Now (hand-over):** all five slices merged, B-1076 and B-1079 done, docs folded (data-layer, sync). No slice, no fix agent in flight; slice worktrees `code-health-7-1` to `-5` kept until green.

- **Wave run:** on d9a74d229 `flake` (integration: accountDelete, symptomEntryType; files this branch doesn't touch; passed on rerun). On a51128634 and 0c1c84c3 `file`: `timelineHeader` stopped by CI's watchdog, B-1219, fixed by fixes-bug (3f93789bc), now synced. **Out: `risa ci run components` on 5c449b5b** (read the verdict with `risa ci`). If a shard still stops on `timelineHeader`, it isn't that timer: send the run link to fixes-bug (Capt Saru) and the backlog session. No `--force`, no lower tier, no scripts/ci edit (backlog session agrees, 2026-11-29).
- **Browser checks** (`risa browser --changed --base dev`: roundtrip, live-notes): passed before and after the first dev sync; rerunning after the second (recheck if not recorded here).
- **Next:** on a green verdict: `risa rm` the slice worktrees, `risa pr`, `risa review --wait`, triage, `risa land code-health-7 --tier components -m "refactor(code-health-7): …(B-1076, B-1079)"`, landing report (`risa ask --report`), `risa status-trim`, `risa rm code-health-7` last (the last wave: all slices land together).
- **For the landing report:** refactor only, nothing a screen shows changes; slice 4 compared every path of `upsert`/`upsertOccurrence`; the null-row path returns `WROTE_NOTHING` after a write, as before; B-752's note was corrected.

| Slice | Wave | State  | Merge into `prd/code-health-7` (slice commits) |
| ----- | ---- | ------ | ---------------------------------------------- |
| 1     | 1    | merged | e9aadfb70 (f30e325a3)                          |
| 2     | 1    | merged | 3796ea6c3 (c11b9c90c)                          |
| 3     | 2    | merged | 87f919930 (f3dc56e13)                          |
| 4     | 2    | merged | 2e966962f (5a71173d0)                          |
| 5     | 3    | merged | d21d47ddf (3ef838967)                          |

**Backlog:** claim B-1076 when slice 1 starts and `risa backlog done` it after slice 5; claim B-1079 when slice 2 starts and done it after slice 4.

## Architectural decisions

Durable decisions every slice follows:

- **No behaviour change, no migration, no new dependency.** Every existing test passes unchanged. A refusal's message, an error's code or issues, or an upsert's answer that would differ means stop and tell the orchestrator.
- **Use the shared helper, delete the copy.** Device writers: `refuse` and `invalid` from `apps/web/app/lib/core/api.ts`, `canWrite` from `apps/web/app/lib/timeline/timeline.sync.ts`. todoService: `createIfAbsent` from `packages/data/src/services/upserted.ts`, `invalid(code, error)` from `packages/data/src/services/invalid.ts`. No re-export shims.
- **Nothing under `lib/medications/`:** its writers and their `refusals.test.ts` entries are `code-health-9`'s (B-1088). Leave those entries as they are, or absent if `code-health-9` has already removed them; never relabel them.
- **One slice per guard per wave.** Slices 1, 3 and 5 each edit `refusals.test.ts` `EXCEPTIONS`, so they run in waves 1, 2 and 3; slice 4 alone edits `serviceLayout.test.ts`.
- **Comments say what the code does** (code-health-3's plan-reference guard): no comment names a slice, a PRD or this plan.
- **Loops don't edit AGENTS.md or existing docs.** The orchestrator folds the docs at landing (below).

## How to run this plan

- **Waves:** (1, 2) → (3, 4) → (5). Slice 4 needs slice 2's `WROTE_NOTHING` marker; slices 3 and 5 follow 1 and 3 only because they share the guard.
- **Gates:** the tier the check plan proposes; no browser checks (nothing a screen does changes).
- **What each slice owns:** the files its Build names; no file is shared within a wave.
- **Other topics' hot files:** none running is touched. `code-health-6` (planned) shares `lib/tags/tags.sync.ts` and `lib/todos/todos.sync.ts` (slice 5): this topic runs after it (the row's `After`).
- **Docs at landing (the orchestrator):** `docs/domain/data-layer.md`: PUTs go through `createIfAbsent`, which answers `null` when its create returns `WROTE_NOTHING`. `docs/domain/sync.md` (device writers): refusals come from core `refuse`/`invalid`, writer roles from `canWrite`.
- **When it's done:** the refusals guard lists none of this topic's writers (at most the medications ones, until `code-health-9` lands); `serviceLayout.test.ts` lists no todoService entry.

---

## Slice 1: Event and care period writers onto the shared refusals

Stack: no · Reads: docs/domain/sync.md, docs/domain/appointments.md · Tests: unit · Check: apps/web/app/lib/core/refusals.test.ts

**Backlog:** B-1076. **User stories:** 1, 3.

**What to build**

Delete the local helpers and import `refuse` and `invalid` from `~/lib/core/api`; a local `invalid`'s calls become `invalid("<its message>", error)`:

- `apps/web/app/lib/appointments/appointments.sync.ts` (`refuse`; `RescheduleResult` stays the return type),
- `apps/web/app/lib/appointments/series.sync.ts` (`refuse`; `CreateSeriesResult` stays),
- `apps/web/app/lib/care-periods/carePeriods.sync.ts` (`refuse`, and `invalid` with "The care period is invalid").

In `apps/web/app/lib/core/refusals.test.ts` `EXCEPTIONS`: drop those three (the `medications/` entries are `code-health-9`'s: leave them).

**Acceptance criteria**

- [ ] `refusals.test.ts` passes without the three.
- [ ] `lib/care-periods/carePeriods.sync.test.ts`, `lib/appointments/eventReschedule.test.ts` and `lib/appointments/seriesScope.test.ts` pass unchanged; `pnpm typecheck` passes; `risa check` passes.

**Blocks:** 3.

## Slice 2: createIfAbsent may write nothing

Stack: no · Reads: docs/domain/data-layer.md, docs/domain/sync.md · Tests: integration · Check: packages/data/src/services/upserted.int.test.ts

**Backlog:** B-1079. **User stories:** 4.

**What to build**

- `packages/data/src/services/upserted.ts` (new export `WROTE_NOTHING`, a unique value) `createIfAbsent`: a `create` returning `WROTE_NOTHING` makes it return `null`. Its result type adds `null` only when `create`'s type includes `typeof WROTE_NOTHING` (the marker is excluded from `Upserted<C>`). A `create` returning a model's `null` still gets `asCreated(null)`, as today: no existing caller's answer or type changes.

**Acceptance criteria**

- [ ] New case in `upserted.int.test.ts` (fictional data): a `create` returning `WROTE_NOTHING` makes `createIfAbsent` return `null` and write nothing; the existing cases pass unchanged.
- [ ] `pnpm typecheck` passes with no caller edited; `risa check` passes.

**Blocks:** 4.

## Slice 3: Quick entry, condition and entry-todo writers onto the shared refusals

Stack: no · Reads: docs/domain/sync.md, docs/domain/assistant.md · Tests: unit · Blocked by: 1 · Check: apps/web/app/lib/core/refusals.test.ts

**Backlog:** B-1076. **User stories:** 1, 2, 3.

**What to build**

- `apps/web/app/lib/assistant/quickEntry.sync.ts`: its `refuse(error, index, issues)` becomes `refuseAt(error, index, issues)`, `{ ...refuse(error, issues), index }` with the core `refuse`, and its calls follow.
- `apps/web/app/lib/profiles/conditions.sync.ts`: `refuse`, `invalid` (with "Check the condition and try again") and `canWrite` (from `~/lib/timeline/timeline.sync`) go for the shared ones.
- `apps/web/app/lib/todos/entryTodos.sync.ts`: `refuse` goes for the core one.

In `refusals.test.ts` `EXCEPTIONS`: drop those three.

**Acceptance criteria**

- [ ] `refusals.test.ts` passes without the three.
- [ ] `lib/profiles/conditionActions.test.ts`, `lib/profiles/conditions.test.ts`, `lib/todos/entryTodoPicker.test.ts` and the quick-entry tests under `lib/assistant/` and `components/quick-entry/` pass unchanged; `pnpm typecheck` passes; `risa check` passes.

**Blocks:** 5.

## Slice 4: todoService onto createIfAbsent and the one invalid

Stack: no · Reads: docs/domain/data-layer.md, docs/domain/sync.md, docs/domain/todos.md · Tests: unit · Blocked by: 2 · Check: packages/data/src/services/serviceLayout.test.ts

**Backlog:** B-1079. **User stories:** 4.

**What to build**

- `packages/data/src/services/todoService.ts` `upsert`: onto `createIfAbsent` (the todo model's `getById`, the create, and `immutable` refusing `todoService:immutable` when the group differs or a given recipient differs).
- `upsertOccurrence`: after its parse and occurrence check, onto `createIfAbsent` with `immutable` on the group and as `create` the rest: the role check, `WROTE_NOTHING` for a tick and for an open chain, the writer, recipient and assignee checks, the create (an error returned as it is, a `null` row as `WROTE_NOTHING`, as the function answers `null` for it today), and `(await enqueueCalendarPush(tx, { todoId: id }, "todo")) ?? created`. Every path answers what it does now.
- The `asCreated`/`unchanged` import and the local `invalid` go (`invalid("todoService:invalid", …)` from `./invalid`).
- `packages/data/src/services/serviceLayout.test.ts` `EXCEPTIONS` and `INVALID_EXCEPTIONS`: each loses its todoService entry.

**Acceptance criteria**

- [ ] `serviceLayout.test.ts` passes without either todoService entry.
- [ ] `todo.int.test.ts`, `todoRepeat.int.test.ts`, `todoRaces.int.test.ts` and `upsertReplay.int.test.ts` pass unchanged; `pnpm typecheck` passes; `risa check` passes.

**Blocks:** nothing.

## Slice 5: Tag and todo writers onto the shared refusals

Stack: no · Reads: docs/domain/sync.md, docs/domain/todos.md, docs/domain/tags.md · Tests: unit · Blocked by: 3 · Check: apps/web/app/lib/core/refusals.test.ts

**Backlog:** B-1076. **User stories:** 1, 3.

**What to build**

- `apps/web/app/lib/tags/tags.sync.ts`: `refuse` goes for the core one.
- `apps/web/app/lib/todos/todos.sync.ts`: `refuse` and `invalid` (with "The todo is invalid") go for the core ones.

In `refusals.test.ts` `EXCEPTIONS`: drop those two, leaving no entry of this topic's.

**Acceptance criteria**

- [ ] `refusals.test.ts` passes with none of this topic's writers listed (the medications ones, if still there, are `code-health-9`'s).
- [ ] `lib/todos/todos.sync.browser.test.tsx`, `lib/todos/todoSubtasks.sync.browser.test.tsx` and the tag tests under `lib/tags/` pass unchanged; `pnpm typecheck` passes; `risa check` passes.

**Blocks:** nothing.
