# Plan: Contract migrations 2

> Source PRD: [`plans/contract-migrations-2-prd.md`](contract-migrations-2-prd.md). User-story numbers (US) refer to it. Backlog items B-1061, B-1062 (its server half; the device half is B-1123 in `contract-migrations-3`). Topic `contract-migrations-2`.

## Status

**From the user:** a519 (2026-11-29): drop the simple-mode columns and strip the `simpleMode` key now. a538 (2026-11-29): after two skeptic send-backs, rework slice 5 (the `scrub_todo()` trigger) and land the plan unheld.

**Landing mode:** run everything through (dispatcher start, 2026-11-29): start every ready slice, land each green wave, ask only real questions via `risa ask`.

**Now:** wave 1 landed in dev as def6d047e (PR #426, CI full green run 46279457612, `--no-review`: Codex out of credits); report filed; care-groups.md folded. Wave 2 started 2026-11-29: slice 5 worktree `contract-migrations-2-5`, agent on opus handed off 3416712b4, merged; B-1062 done. Wave 2 CI full run 46280876561: brake; branch failures: format of this plan (fixed), fixtureShape.browser.test.tsx (event_id: no such server column) sent to slice 5 agent as a fix; fix c6d025c04 merged as ffc11f954; full CI rerun out. Slice 5 adds a migration, so its tier is full. Docs to fold at its landing: todos.md (`todo.event_id` out of Drizzle, still in the database and device schema, dropped in `-3`; FK stays until then); sync.md/data-layer.md had no simple-mode or whole-table lines to change.

| Slice | Wave | State  | Merge into `prd/contract-migrations-2` (slice commits) |
| ----- | ---- | ------ | ------------------------------------------------------ |
| 1     | 1    | merged | 08275e9cd (cd59a9dee)                                  |
| 2     | 1    | merged | 9cd55fa55 (50d1ab80f)                                  |
| 3     | 1    | merged | f6385ea2c (6659f9fbb)                                  |
| 4     | 1    | merged | ed1101673 (5f2540c19)                                  |
| 5     | 2    | merged | 50e7465e5 (3416712b4)                                  |

**Backlog:** claim each item when its first slice starts; `risa backlog done` when its last slice merges.

| Item                                           | Slices     |
| ---------------------------------------------- | ---------- |
| B-1061 drop the simple-mode columns and key    | 1          |
| B-1062 `todo.event_id` leaves Drizzle (server) | 2, 3, 4, 5 |

## Architectural decisions

Durable decisions every slice follows:

- **Expand, then contract, a deploy apart.** Code that is live or rollback-able must work with the schema after each migration. The simple-mode columns left the Drizzle schema in `contract-migrations` (on staging), so slice 1 drops them. `todo.event_id` only leaves the Drizzle schema here (slice 5); the column and its FK stay in the database until `contract-migrations-3`.
- **Nothing a member sees changes.** No screen, API shape or permission changes. An existing test that fails for another reason means stop and tell the orchestrator.
- **Migrations:** one per migration slice (1, 5), one per wave. Generate with `pnpm datastore:generate` on the slice's base (`--custom` for hand-written SQL, which keeps the previous snapshot). Read the generated SQL's order. Say "adds a migration", never a number.
- **The todo input schemas keep `eventId`** (create: an event to link; update: ignored). Only the column and what reads it as a column go. The assistant's `addTodo`, the connectors' tools, the todo URLs, `TodoLink` and the device's `createTodo` input are links, not the column: leave them.
- **An old client's `event_id` upload stays accepted and ignored:** `packages/api/src/syncRegistry.ts` keeps it in the todo's `serverSet`; upload fixtures carrying `event_id: null` stay.
- **The device schema, `TodoRow`, `LocalTodo` and the browser tests are untouched** (the device half is `contract-migrations-3`'s), but for the one destructure in slice 2.
- **Tests that need the column use SQL** (`getDb().$client.query`, as `syncEventTodos.int.test.ts` does), never the todo model: the model loses the field in slice 5.
- **Other topics' hot files stay untouched:** `packages/data/src/db/schema/assistant/quickEntry*` (`jot`), `apps/web/app/lib/app-shell/me.ts` (`tags-4`).
- **Comments say what the code does.** No new comment names a slice, a PRD or this plan.
- **Loops don't edit AGENTS.md or existing docs.** The orchestrator folds the docs at landing.

## How to run this plan

- **Waves:** (1, 2, 3, 4) → (5). Slice 5 follows 2, 3 and 4 (they stop every reader of the field it removes) and 1 (one migration per wave).
- **Gates:** integration tier; no browser checks (no screen changes); the roles guards cover the whole-table list.
- **Shared files inside wave 1:** none. Slice 1: a migration, `rolesSql.ts`, `roles.int.test.ts`. Slice 2: `todoRepeat.ts` and its unit test, `todoRules.ts`, one line of `todos.sync.ts`. Slice 3: four data-service integration tests. Slice 4: two integration tests and two seed files.
- **Docs at landing (the orchestrator):** `care-groups.md` and `data-layer.md` (the simple-mode columns and key: dropped), `sync.md` if it lists the whole-table tables (`care_group`, `care_group_member` off the list), `todos.md` (`todo.event_id`: out of the Drizzle schema, still in the database and the device schema, dropped in `-3`; the FK stays until then).
- **When it's done:** set `contract-migrations-2` done. `contract-migrations-3` stays on `hold` until `origin/staging` contains this topic (the user's promotion).

---

## Slice 1: Drop the simple-mode columns and key

Stack: no · Reads: docs/domain/care-groups.md, docs/domain/data-layer.md, docs/domain/sync.md · Tests: integration · Check: packages/data/src/db/roles/roles.int.test.ts · Blocked by: none

**Backlog:** B-1061. **User stories:** 1, 2, 3.

### What to build

- Adds a migration with `pnpm datastore:generate --custom` (the snapshot already lacks the columns): a header comment (the retired simple-mode columns and key; their values live in the `easy_*` columns and `easyMode`), then
  - `ALTER TABLE "care_group_member" DROP COLUMN "simple_mode";`
  - `ALTER TABLE "care_group_member" DROP COLUMN "simple_mode_locked";`
  - `ALTER TABLE "care_group" DROP COLUMN "simple_tiles";`
  - `UPDATE "user" SET "preferences" = "preferences" - 'simpleMode' WHERE "preferences" ? 'simpleMode';`

  each followed by `--> statement-breakpoint`.

- `packages/data/src/db/roles/rolesSql.ts` `REPLICATION_WHOLE_TABLES`: remove `"care_group"` and `"care_group_member"` and their two comment bullets.
- `packages/data/src/db/roles/roles.int.test.ts`: one case: `information_schema.columns` has none of the three columns.

### Acceptance criteria

- [ ] `roles.int.test.ts` passes: the new case, the replication role's `SELECT *` on every synced table, and the table grants matching the shorter list.
- [ ] `pnpm datastore:generate` afterwards finds nothing to generate.
- [ ] `git grep -n -E "simple_mode|simple_tiles" -- packages/data/src ':!packages/data/src/db/migrations'` is empty.
- [ ] `risa check` green.

**Blocks:** 5 (one migration per wave).

---

## Slice 2: A repeat's next todo carries no event column

Stack: no · Reads: docs/domain/todos.md · Tests: unit · Check: packages/data/src/domain/appointments/todoRepeat.test.ts · Model: sonnet · Blocked by: none

**Backlog:** B-1062. **User stories:** 4.

### What to build

- `packages/data/src/domain/appointments/todoRepeat.ts`: remove `eventId: null` from the `TodoOccurrence` type and from `occurrenceOn`'s returned object.
- `packages/data/src/domain/appointments/todoRepeat.test.ts`: remove `eventId: null` from the expected occurrences. The cases giving the ticked todo an `eventId` keep it as input (it is not carried).
- `apps/web/app/lib/todos/todos.sync.ts`: in the tick's next-occurrence write, the destructure `const { id, groupId, recipientId, eventId: _e, ...content } = next;` becomes `const { id, groupId, recipientId, ...content } = next;`; its comment keeps only "The group and recipient never change."
- `packages/data/src/domain/todos/todoRules.ts` `NON_DONE_FIELDS`: remove `"eventId"`.

### Acceptance criteria

- [ ] `todoRepeat.test.ts` passes: no occurrence has an `eventId` key.
- [ ] `risa check` green.

**Blocks:** 5.

---

## Slice 3: Data-service tests read the event column with SQL

Stack: no · Reads: docs/domain/todos.md · Tests: integration · Check: packages/data/src/services/todo.int.test.ts · Blocked by: none

**Backlog:** B-1062. **User stories:** 4, 5.

Test changes only: each passes before and after slice 5.

### What to build

- `packages/data/src/services/todo.int.test.ts`: `setEventColumn` writes with SQL (`UPDATE todo SET event_id = $2 WHERE id = $1`, through `getDb().$client.query`), not `todoModel.update`. Where a case asserts a service result's `eventId`, read the column with SQL instead (`SELECT event_id FROM todo WHERE id = $1`) when the case is about the column (an old client's `eventId` ignored, the column left as it was), else drop the key from the expected object.
- `packages/data/src/services/entryTodo.int.test.ts`: the column read (`todoModel.getById(…).eventId`) and `oldClientTodo`'s write go through SQL the same way.
- `packages/data/src/services/assistantAction.int.test.ts`: the `addTodo` case's `eventId: null` on the todo becomes a SQL read of `event_id` (null); the link-row assertion stays.
- `packages/data/src/services/todoRepeat.int.test.ts`: remove `eventId: null` from the expected next occurrence.

### Acceptance criteria

- [ ] `todo.int.test.ts`, `entryTodo.int.test.ts`, `assistantAction.int.test.ts` and `todoRepeat.int.test.ts` pass, unchanged in meaning.
- [ ] `git grep -n "eventId" -- packages/data/src/services/todo.int.test.ts packages/data/src/services/entryTodo.int.test.ts` shows only inputs (an old client's `eventId` passed to a service) and SQL parameters, no model `data` or result read.
- [ ] `risa check` green.

**Blocks:** 5.

---

## Slice 4: Old-client tests and seeds stop writing the event column

Stack: no · Reads: docs/domain/todos.md, docs/domain/sync.md · Tests: integration, unit · Check: packages/api/src/syncEventTodos.int.test.ts · Blocked by: none

**Backlog:** B-1062. **User stories:** 4, 5.

Each change passes before and after slice 5.

### What to build

- `packages/api/src/syncEventTodos.int.test.ts`: both old-client todos (the event-move case and the PUT/PATCH case) get their `event_id` through SQL (`UPDATE todo SET event_id …`), not the todo model's `data: { eventId }`; the move case's check of the model's result (`stored?.eventId`) becomes `SELECT event_id FROM todo WHERE id = $1`; the other reads already use SQL; the upload ops carrying `event_id` stay (an old client's, accepted and ignored).
- `packages/data/src/db/todoRename.int.test.ts`: the same for its `data: { eventId: event.id }` write; its SQL reads and the FK definition check (`ON DELETE SET NULL (event_id)`) stay.
- `packages/data/src/db/seeds/todos.ts`: the seed row's event becomes `linkedEventId` (not a todo column); the insert's map strips it with `assignee`, `author` and `doneBy`; the link rows read `row.linkedEventId`.
- `packages/data/src/db/seeds/tedderFamily.ts`: remove the todo rows' `eventId: null`.

### Acceptance criteria

- [ ] `syncEventTodos.int.test.ts` and `todoRename.int.test.ts` pass, unchanged in meaning; `packages/data/src/db/seeds/todos.test.ts` passes.
- [ ] `git grep -n "eventId" -- packages/data/src/db/seeds` is empty.
- [ ] `risa check` green.

**Blocks:** 5.

---

## Slice 5: `todo.event_id` leaves the Drizzle schema

Stack: no · Reads: docs/domain/todos.md, docs/domain/data-layer.md · Tests: unit, integration · Check: packages/api/src/scrubSpec.test.ts · Blocked by: 1, 2, 3, 4

**Backlog:** B-1062. **User stories:** 4, 5.

### What to build

- `packages/data/src/db/schema/todos/todo.ts`: remove the `eventId` column and its part of the links comment, the `todo_event_fk` foreign key and its comment, `"eventId"` from `TODO_CONTENT_FIELDS`, and `eventId` from `todoContentOf`'s parameter and result. `todoFields.eventId` and `todoUpdateZSchema.eventId` stay (inputs; see _Architectural decisions_).
- Adds a migration with a plain `pnpm datastore:generate` (not `--custom`, which keeps the previous snapshot): replace its `DROP CONSTRAINT "todo_event_fk"` and `DROP COLUMN "event_id"` with a comment (the column and FK stay in the database until a later migration drops them; the snapshot already has them gone) and `SELECT 1;`, as the simple-mode Drizzle step did. If it generates anything else, stop and tell the orchestrator.
- `packages/data/src/domain/sync/scrub.ts`: remove the todo's `event_id: "null"`.
- The same migration, after the comment: `CREATE OR REPLACE FUNCTION scrub_todo()` copied from its latest definition (`0051_scrub_deleted.sql`, or a later migration that replaced it) without the `NEW.event_id := NULL;` line, so the trigger matches the spec and names no column a later migration drops. It changes no stored row.
- Fix any server type error the removal shows (`git grep -n "eventId" -- packages/data/src packages/api/src` reading a todo row); the device and the inputs stay.

### Acceptance criteria

- [ ] `scrubSpec.test.ts` passes (a rule for every content column, only real columns); `packages/api/src/scrub.int.test.ts` passes (the live triggers match the spec).
- [ ] `pnpm datastore:generate` afterwards finds nothing to generate.
- [ ] `git grep -n -E "event_id|eventId" -- packages/data/src/db/schema/todos/todo.ts` shows only the two input fields and `BAD_TODO_LINK_ISSUES`.
- [ ] `syncEventTodos.int.test.ts` still passes (an old client's `event_id` accepted, the column as it was).
- [ ] `risa check` green.

**Blocks:** `contract-migrations-3`.
