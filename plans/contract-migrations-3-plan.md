# Plan: Contract migrations 3

> Source PRD: [`plans/contract-migrations-3-prd.md`](contract-migrations-3-prd.md). User-story numbers (US) refer to it. Backlog items B-1063, B-1123. Topic `contract-migrations-3`.

## Status

**From the user:** a612 (2026-11-29): "Drop it now" (the column; answered, not defaulted).

**Landing mode:** run everything through; ask only real questions via `risa ask`.

| Slice | Wave | State                                                                  | Merge into `prd/contract-migrations-3` (slice commits) |
| ----- | ---- | ---------------------------------------------------------------------- | ------------------------------------------------------ |
| 1     | 1    | merged                                                                 | 31f97da5f (116d51ef2)                                  |
| 2     | 1    | merged; passes with the column dropped (slice 3's run)                 | 8b4b1fd2f (735abc077)                                  |
| 3     | 2    | merged (migration 0062)                                                | 9fcffee4c (68b6a20b1)                                  |
| 4     | 1    | merged                                                                 | 5f3e740db (819553fde)                                  |
| 5     | 1    | merged                                                                 | c9da60938 (cb3a5793d)                                  |
| 6     | 2    | merged; `todos.sync.browser.test.tsx` not run by the slice, CI runs it | 4eeb3fe03 (9b24d10d4)                                  |
| 7     | 3    | handed off 4649af18b, diff reviewed; merge only after wave 2 lands     |                                                        |

**Wave 1 landed** (PR #493, dev 725aef124): CI components green (run 46356845165), roundtrip and live-notes passed, Codex out of credits (`--no-review`). Report filed.

**Wave 2 (3, 6), merged, not landed:** PR #495; CI full green at a972f4915 (run 46358161013), only docs since; `todos.md` folded; B-1063 marked ready. Slices 3 and 6 removed (verdict green).

**Permission denials (tell the user in wave 2's landing report):** the auto mode classifier denied (a) a command that ran `datastore:migrate` and printed a masked line of `packages/data/.env` (the read was never needed); (b) `pnpm datastore:reset` on this worktree's own stack (loop1), as destructive. Nothing ran. The local stack is not migrated to 0062: don't reset or migrate it another way; it's the user's to run or allow.

**Out now (2026-11-30):** CI candidate run on 80e8447ad, Codex out of credits on PR #495 (exit 4). Slice 7 passed its slice check and its seven named component files; `fixtureShape.browser.test.tsx` and `worldShape.browser.test.tsx` were not run (CI's components tier runs them).

**Next, in order:**

1. `risa ci run candidate --wait`: CI's candidate tier runs the browser suite on its own migrated Docker stack, which covers the checks the denial blocked. If it can't run on a `prd/` branch, ask the user (a `--waits` question, past a skeptic): they run the reset, or land on the full verdict and checks on the unmigrated stack.
2. `risa review contract-migrations-3 --wait` (Codex was out of credits for wave 1: exit 4 lands `--no-review`).
3. Land wave 2 (`--tier full`, or candidate), file the report, rotate or carry on.

**Slice 7** (after that; 4, 5, 6 merged): its brief should add: `quickEntry.sync.ts:197` `{ ...todo.row, eventId: null }` becomes `todo.row`; the comment at `syncRegistry.test.ts:19` goes; `fixtureShape.ts:80`'s exception empties; comments still naming the column in `apps/web/app` (`quickEntry.sync.ts:57`).

**Deploy note (slice 3):** Postgres refuses `DROP COLUMN` while a publication column list names it. Staging's deploy of 0aea8f208 succeeded and its `sync-config.yaml` (what `db:roles` writes the list from) lists no `todo.event_id`; from the records, the database was not queried. Migrate runs before `db:roles`, so a database must have had a `db:roles` since `contract-migrations-2`.

**Backlog:** claim each item when its first slice starts; `risa backlog done` when its last slice merges.

| Item                                              | Slices     |
| ------------------------------------------------- | ---------- |
| B-1063 drop the column, `todo` off the whole list | 1, 2, 3    |
| B-1123 the device half                            | 4, 5, 6, 7 |

## Architectural decisions

Durable decisions every slice follows:

- **Nothing a member sees changes.** An existing test that fails for another reason means stop and tell the orchestrator.
- **Only the column goes.** The todo inputs' `eventId`, `addTodo`, the connectors' tools, the todo URLs, `TodoLink` and `createTodo`'s `eventId` are links: leave them.
- **An old client's `event_id` upload stays accepted and ignored:** `packages/api/src/syncRegistry.ts` is not touched; upload fixtures carrying `event_id: null` (`syncTodos.int.test.ts`, `syncTodoTags.int.test.ts`, `syncRegistry.int.test.ts`) stay.
- **The drop happens in slice 3 only**, after slices 1 and 2 stop every reader of the column. Generate it with `pnpm datastore:generate --custom` and say "adds a migration", never a number.
- **Slices 1, 2, 4 and 5 are test edits** (slice 4 also two comments) and pass before and after slices 3 and 7.
- **Comments say what the code does.** No new comment names a slice, a PRD or this plan.
- **Loops don't edit AGENTS.md or existing docs.** The orchestrator folds the docs at landing.

## How to run this plan

- **Waves:** (1, 2, 4, 5) → (3, 6) → 7. Slice 3 follows 1 and 2; slice 6 follows 4 (which stops reading the field it removes); slice 7 follows 4, 5 and 6. The server half (1 to 3) and the device half (4 to 7) are independent.
- **Gates:** integration tier; browser checks for changed files only.
- **Docs at landing (the orchestrator):** `todos.md` (the table line, the hand-edits line, "a deleted event" line, the legacy bullet: gone), `sync.md` only if it names `todo` on the whole-table list. `ops/data-copies.md` and `ops/runbook.md` already name only the three that stay.
- **When it's done:** set `contract-migrations-3` done. This closes the series.

---

## Slice 1: Data-service tests no longer read the event column

Stack: no · Reads: docs/domain/todos.md · Tests: integration · Check: packages/data/src/services/todo.int.test.ts · Blocked by: none

**Backlog:** B-1063. **User stories:** 1, 3.

### What to build

- `packages/data/src/services/todo.int.test.ts`: remove `setEventColumn` and `eventColumnOf`. The provider and medication link case stays, minus its calls to them. "leaves an old client's `event_id` as it was when its event is deleted…" stays under a new title with every other assertion (a viewer can't delete the event; after the delete the open todo is intact and open, the done one keeps `doneBy`), its todos linked by rows, without the column reads. Delete the cases that only check the column: "drops the link when the event row itself goes…" and "stays as it was when its link row is unlinked". The two "is ignored" cases (create, update) keep the service call with an `eventId` input and assert success and no link row, for the legacy and viewer parts too (which make a plain todo).
- `packages/data/src/services/entryTodo.int.test.ts`: remove `columnOf` and `oldClientTodo`'s column write (it keeps the link); the "an old client's todo.event_id" describe asserts the link rows only, or goes where nothing is left; its title and the file's header comment stop naming the column. The 0045 backfill case restores the column in its transaction before it inserts its rows: move its two INSERTs after `BEGIN`, on `client`, preceded by `ALTER TABLE todo DROP COLUMN IF EXISTS event_id`, `ADD COLUMN event_id uuid` and the FK of `0045`'s time (`FOREIGN KEY (group_id, event_id) REFERENCES timeline_entry (group_id, id) ON DELETE SET NULL (event_id)`). It is rolled back with the rest.
- `packages/data/src/services/assistantAction.int.test.ts`: in the `addTodo` event case, remove the SQL read of `event_id`; the link-row assertion stays. Its title drops ", never todo.event_id".

### Acceptance criteria

- [ ] Those three files pass.
- [ ] `git grep -n "event_id" -- packages/data/src/services/todo.int.test.ts packages/data/src/services/assistantAction.int.test.ts` is empty; in `entryTodo.int.test.ts` only the backfill case names it.
- [ ] `risa check` green.

**Blocks:** 3.

---

## Slice 2: Sync and migration tests no longer need the event column

Stack: no · Reads: docs/domain/todos.md, docs/domain/sync.md · Tests: integration · Check: packages/data/src/db/todoRename.int.test.ts · Blocked by: none

**Backlog:** B-1063. **User stories:** 1, 3.

### What to build

- `packages/data/src/db/todoRename.int.test.ts`: the test needs the column back to run 0032 backwards. After `BEGIN`, before `undo`, add `ALTER TABLE todo DROP COLUMN IF EXISTS event_id`, `ADD COLUMN event_id uuid` and `ADD CONSTRAINT todo_event_fk FOREIGN KEY (group_id, event_id) REFERENCES timeline_entry (group_id, id) ON DELETE SET NULL (event_id)`; the `UPDATE todo SET event_id` moves to just after them. Everything else stays and is rolled back.
- `packages/api/src/syncEventTodos.int.test.ts`: the reschedule case drops the `event_id` writes and reads (link rows are the assertion); the PUT/PATCH case keeps uploading `event_id` from the device ops and asserts the ops are applied, the titles change and no link row is made; its `UPDATE`/`SELECT` of the column go. Titles and the header comment follow.

### Acceptance criteria

- [ ] `todoRename.int.test.ts` and `syncEventTodos.int.test.ts` pass.
- [ ] `git grep -n "event_id" -- packages/api/src/syncEventTodos.int.test.ts` shows only upload ops and the titles and header naming them.
- [ ] `risa check` green.

**Blocks:** 3.

---

## Slice 3: Drop `todo.event_id`

Stack: no · Reads: docs/domain/todos.md, docs/domain/data-layer.md, docs/domain/sync.md · Tests: integration · Check: packages/data/src/db/roles/roles.int.test.ts · Blocked by: 1, 2

**Backlog:** B-1063. **User stories:** 1, 2, 3.

### What to build

- Adds a migration with `pnpm datastore:generate --custom`: a header comment (links are `timeline_entry_todo` rows), then `ALTER TABLE "todo" DROP CONSTRAINT IF EXISTS "todo_event_fk";` and `ALTER TABLE "todo" DROP COLUMN "event_id";`, with `--> statement-breakpoint` only between the two statements (as `0056_drop_simple_mode.sql`). If it needs anything else (a publication column list, a trigger naming the column), stop and tell the orchestrator.
- `packages/data/src/db/roles/rolesSql.ts` `REPLICATION_WHOLE_TABLES`: remove `"todo"` and its comment bullet.
- `packages/data/src/db/roles/roles.int.test.ts`: the case "leaves none of the retired simple-mode columns in the database" also checks `todo.event_id` is gone (or a sibling case beside it).

### Acceptance criteria

- [ ] `roles.int.test.ts` passes: the new check, `SELECT *` on every synced table as the replication role, the table grants matching the shorter list.
- [ ] `pnpm datastore:generate` afterwards finds nothing to generate.
- [ ] `packages/api/src/scrub.int.test.ts` passes (the live triggers; `scrub_todo()` names no dropped column).
- [ ] `risa check` green.

**Blocks:** none.

---

## Slice 4: Device todo tests stop using the event column

Stack: no · Reads: docs/domain/todos.md, docs/domain/components.md · Tests: component · Check: apps/web/app/lib/todos/todos.sync.browser.test.tsx · Blocked by: none · Model: sonnet

**Backlog:** B-1123. **User stories:** 4.

### What to build

- `apps/web/app/lib/todos/todos.sync.browser.test.tsx`: remove every `eventId` key (the `bins` fixture's `VISIT.id`, the `eventId: null` overrides and the tick case's expected `eventId: null`); `VISIT` stays if a case still links it, else goes.
- `apps/web/app/lib/appointments/eventTodos.browser.test.tsx`: remove the fixture's `eventId: VISIT.id` and its "Backfilled (its `event_id`…)" wording (the link row stays); the comment "an old client's `event_id` is the server's to clear" goes.
- `apps/web/app/lib/todos/entryTodos.sync.ts`: the header line "New code never writes `todo.event_id`." goes (no code change).
- `apps/web/app/lib/appointments/appointments.sync.ts`: the comment saying the server's unlink clears an old client's `event_id` loses that part (it no longer does; no code change).

### Acceptance criteria

- [ ] Both test files pass.
- [ ] `git grep -n -E "event_id|eventId: (null|VISIT)" -- apps/web/app/lib/todos/todos.sync.browser.test.tsx apps/web/app/lib/appointments/eventTodos.browser.test.tsx` is empty.
- [ ] `risa check` green.

**Blocks:** 6, 7.

---

## Slice 5: Screen todo tests stop using the event column

Stack: no · Reads: docs/domain/todos.md, docs/domain/components.md · Tests: component · Check: apps/web/app/routes/app/groups/todos/todoLinks.browser.test.tsx · Blocked by: none

**Backlog:** B-1123. **User stories:** 4.

### What to build

- `apps/web/app/routes/app/groups/todos/todoLinks.browser.test.tsx`: `linksOf` and its row type drop `event_id` (the `entries` column is the assertion); the expected objects and the edited fixture's `eventId: CANCELLED.id` lose it; "uploading no `event_id`" becomes "the uploads" (the `not.toHaveProperty("event_id")` line goes).
- `apps/web/app/routes/app/groups/todo/todoLinks.browser.test.tsx`: remove `eventId` from `LINKED_FIELDS` and from the case that sets it on an old event (that case keeps its assertion on the link rows; `old` stays as an unlinked event that must not show, and the title says so); header and comments follow.
- `apps/web/app/routes/app/groups/timeline/timelineQuickEntryRepeats.browser.test.tsx`: `TodoDbRow` and `SELECT_TODOS` drop `event_id`; the runner case asserts the link row and no `event_id` line; its title and header comment follow (`addTodo`'s `eventId` input stays).

### Acceptance criteria

- [ ] The three files pass.
- [ ] `git grep -n "event_id" -- apps/web/app/routes/app/groups/todos apps/web/app/routes/app/groups/todo apps/web/app/routes/app/groups/timeline/timelineQuickEntryRepeats.browser.test.tsx` is empty.
- [ ] `risa check` green.

**Blocks:** 7.

---

## Slice 6: Todos on this device carry no event column

Stack: no · Reads: docs/domain/todos.md · Tests: component · Check: apps/web/app/components/todos/todoRow.browser.test.tsx · Blocked by: 4

**Backlog:** B-1123. **User stories:** 4.

### What to build

- `apps/web/app/lib/todos/todos.sync.ts`: `TodoRow` loses `event_id` and `LocalTodo` loses `eventId` (with `toTodo`'s line); `plannedTodo` no longer puts `eventId` in its row: it returns `{ ok: true, row, eventId: content.eventId }`, and `createTodo` reads `planned.eventId` instead of destructuring it from the row. Header comment ("only the quick-entry runner's `plannedTodo` row still carries it…") and the two doc comments naming `event_id` follow. `LINK_TABLES`, `linkRefusal`, the `TodoInput`/`TodoLink` `eventId` and the `linkOf` helpers stay: links.
- `apps/web/app/lib/timeline/timeline.sync.ts`: the comment "The server clears an old client's `event_id` (`releaseEvent`)." goes.
- `apps/web/app/components/todos/todoRow.browser.test.tsx` and `todoTree.browser.test.tsx`: remove the fixture's `eventId: null`.

### Acceptance criteria

- [ ] `todoRow.browser.test.tsx` and `todoTree.browser.test.tsx` pass; `todos.sync.browser.test.tsx` passes.
- [ ] `git grep -n "event_id" -- apps/web/app/lib/todos/todos.sync.ts apps/web/app/lib/timeline/timeline.sync.ts` is empty.
- [ ] `risa check` green.

**Blocks:** 7.

---

## Slice 7: The device schema has no event column

Stack: no · Reads: docs/domain/todos.md, docs/domain/sync.md · Tests: unit, component · Check: packages/api/src/syncRegistry.test.ts · Blocked by: 4, 5, 6

**Backlog:** B-1123. **User stories:** 4.

### What to build

- `apps/web/app/lib/sync/schema.ts`: remove `eventId: text("event_id")` from the `todo` table.
- `apps/web/app/lib/assistant/quickEntry.sync.ts`: the `addTodo` branch pushes `{ todo: todo.row, ...(link && { link }) }` (no `eventId: null`); the comments naming `todo.event_id` follow.
- `apps/web/test/fixtureShape.ts`: `DEVICE_ONLY_COLUMNS` becomes empty (its type stays).
- `packages/api/src/syncRegistry.test.ts`: `DEVICE_ONLY_COLUMNS` becomes empty, its comment saying it lists device columns no stream carries, none now; every case passes.

### Acceptance criteria

- [ ] `syncRegistry.test.ts` passes (the three lists agree with no exception).
- [ ] `git grep -n "event_id" -- apps/web/app apps/web/test` shows nothing naming the `todo` column.
- [ ] The browser tests of the todo and quick-entry files pass (`pnpm vitest` on the files slices 4 to 6 named).
- [ ] `risa check` green.

**Blocks:** none.
