# PRD: Contract migrations 2 (drop simple mode; `todo.event_id` leaves Drizzle)

Topic `contract-migrations-2`. Backlog items B-1061 (drop the simple-mode columns and the `simpleMode` preference key), B-1062 (`todo.event_id` leaves the Drizzle schema; its device half is B-1123, cut to `contract-migrations-3`). Plan: [`plans/contract-migrations-2-plan.md`](contract-migrations-2-plan.md). Before it: [`contract-migrations`](contract-migrations-prd.md) (on `origin/staging`, checked 2026-11-29). After it: `contract-migrations-3` (drop `todo.event_id`; now also the device half of B-1062), held until this topic is on staging.

## Decisions

| Decision                                                                                                                                                                                                                                           | Why                                                                                                                                                                              | Source                                                     | Cost to change later                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------- |
| The three simple-mode columns are dropped and the `simpleMode` key is stripped from every `user.preferences`                                                                                                                                       | B-1061's own words; their values were copied to `easy_*` (0034, 0036), nothing reads them, and the Drizzle step (0054) is on staging                                             | asked (a519, skeptic s133): as recommended                 | high: dropped columns don't come back |
| B-1062's device half (the device schema's `event_id`, `TodoRow`/`LocalTodo`, seven browser-test fixtures, `DEVICE_ONLY_COLUMNS`, the `quickEntry.sync.ts` and `timeline.sync.ts` lines) moves to B-1123 in `contract-migrations-3`                 | the whole item is about ten slices; the device half is independent of the server's schema (no stream carries the column) and its type change takes every fixture with it         | preference (a PRD stays small: cut into follow-ons)        | low: backlog move                     |
| The FK `todo_event_fk` and the column stay in the database; the generated `DROP CONSTRAINT` and `DROP COLUMN` are replaced by a comment                                                                                                            | the code on staging still selects `event_id` (expand, then contract, a deploy apart); `-3`'s drop takes the FK with it                                                           | assumed (the runbook's rule, as `contract-migrations` did) | low                                   |
| An old client's `event_id` upload stays accepted and ignored (`serverSet` keeps it); the upload test fixtures carrying `event_id: null` stay                                                                                                       | an old device's queued upload must not be refused; the fixtures stand for such a client                                                                                          | assumed                                                    | low                                   |
| The todo input schemas keep `eventId` as an input (create: an event to link, as the device and the assistant pass it; update: ignored); only the column, its FK line, `TODO_CONTENT_FIELDS`' entry and `todoContentOf`'s read go                   | the input is the link, not the column; dropping it would refuse old callers and is the device half's to revisit                                                                  | assumed                                                    | low                                   |
| A todo deleted from slice 5 on keeps its `event_id` (the scrub spec and the `scrub_todo()` trigger, replaced in the same migration, stop naming it); nothing has written the column since `contract-migrations`, so only an old todo can carry one | the scrub spec must name only Drizzle columns (`scrubSpec.test.ts`) and the trigger must match it (`scrub.int.test.ts`); `-3`'s drop needs the trigger to stop naming the column | assumed                                                    | low                                   |
| Seeded todos keep linking their event through link rows, taken from the seed's own event field, not the column                                                                                                                                     | the seed makes the link rows from `row.eventId` today                                                                                                                            | assumed                                                    | low                                   |
| The topic runs after `free-limits-2`                                                                                                                                                                                                               | it is running and holds `packages/data/src/db/migrations/` hot                                                                                                                   | assumed                                                    | low: row order                        |

Skeptic (plan): s133 sent it back: the column drop and key strip were a data loss recorded as assumed (now asked, a519: drop and strip now); slice 4 missed `syncEventTodos.int.test.ts`'s model-result read (named now); B-1062's device half had no item (B-1123 filed in `contract-migrations-3`, B-1062's title narrowed). Declined: asking about the scrub (nothing has written `event_id` since `contract-migrations`, and `-3` drops it). s137 sent the rework back: the live `scrub_todo()` trigger still nulls `event_id`, so the drift test fails. Fixed: slice 5's migration replaces the trigger without that line; its Check is `scrubSpec.test.ts`; B-1063 notes the order. Two send-backs went to the user (a538): rework and land, unheld.

Check-plan passes. For the skeptic: slices 3 and 4 each edit more than one test file (slice 4 also two seed files). Each file's change is independent, passes before and after slice 5, and is a few lines; one slice per file would cost a worktree, a check and a review for each three-line edit. Slices 1 and 5 add a migration under `packages/data/src/db/migrations/` (`free-limits-2`'s hot prefix); the row's `After` holds this topic until `free-limits-2` is done.

## Problem

From the side of whoever runs Caretook's database and sync:

- `care_group_member.simple_mode` and `simple_mode_locked`, `care_group.simple_tiles` and the `simpleMode` key in `user.preferences` are unread and out of the Drizzle schema, but still in the database. They keep `care_group` and `care_group_member` on the replication role's whole-table list, so the replication role can read columns no stream needs.
- `todo.event_id` is no longer written, uploaded or synced, but the Drizzle schema still names it, so every todo read selects it and it can't be dropped.

## Solution

- **Simple mode is gone from the database:** one migration drops the three columns and strips the key; `care_group` and `care_group_member` leave the whole-table list, read column by column like other tables.
- **`todo.event_id` leaves the Drizzle schema** (the server's types, the repeat occurrence, the rules' field list, the scrub, the seeds and the tests that named it), ready for `contract-migrations-3` to drop it a deploy later.

Nothing a member sees changes.

## User stories

1. As the operator, I want the retired simple-mode columns dropped, so that the database holds no data nothing reads. (B-1061)
2. As the operator, I want the retired `simpleMode` key gone from every user's preferences, so that settings hold only the keys the app knows. (B-1061)
3. As the operator, I want `care_group` and `care_group_member` read by the replication role column by column, so that it reads only what the streams need. (B-1061)
4. As the operator, I want `todo.event_id` out of the Drizzle schema and every server type, so that a later migration can drop it without breaking live or rolled-back code. (B-1062)
5. As a caretaker on an old app version, I want my todo uploads still accepted, so that my offline changes aren't refused. (B-1062)

## Implementation decisions

- **Migrations** (two, numbered at landing, one per wave): the simple-mode drop, hand-written (`--custom`, the snapshot already lacks the columns): `ALTER TABLE … DROP COLUMN` for the three, then `UPDATE "user" SET "preferences" = "preferences" - 'simpleMode' WHERE "preferences" ? 'simpleMode'`; the `todo.event_id` Drizzle step, a plain generate whose `DROP CONSTRAINT "todo_event_fk"` and `DROP COLUMN "event_id"` are replaced by a comment (its snapshot drops both, so no later generate emits them), then `CREATE OR REPLACE FUNCTION scrub_todo()` without its `event_id` line.
- **The replication whole-table list** loses `care_group` and `care_group_member` and their comment bullets; `user`, `note_document`, `timeline_entry` and `todo` stay. After the drop, both tables' streams list every column.
- **The repeat occurrence** (the shared domain's next todo of a chain) no longer carries `eventId`; the server and device callers that strip it stop doing so.
- **The todo rules' field list** (the fields a done-only change may not touch) loses `eventId`.
- **The todo schema module:** the column and its FK go; `todoContentOf` stops reading it; `TODO_CONTENT_FIELDS` loses it; the Zod inputs keep `eventId` (see _Decisions_).
- **The upload registry** keeps `event_id` in the todo's `serverSet`; the stream and the device schema are unchanged here.
- **No API, screen or permission change.**

## Testing decisions

- Integration tests against Postgres: the roles guards (`roles.int.test.ts`: every synced table answers `SELECT *` for the replication role, the table grants match the list) prove the two tables can leave the list; the todo services' and old-client tests read and write the column with SQL where a case needs it.
- Unit tests: the repeat occurrence (`todoRepeat.test.ts`); the scrub spec against the Drizzle schema (`scrubSpec.test.ts`); the live triggers against the spec (`scrub.int.test.ts`, integration).
- `pnpm datastore:generate` finds nothing to generate after each migration slice.
- No component or browser test: nothing a screen shows changes, and the device is untouched but one destructure.

## Out of scope

- Dropping `todo.event_id` and taking `todo` off the whole-table list (`contract-migrations-3`, B-1063).
- The device half of B-1062 (B-1123, in `contract-migrations-3`).
- The device's `me.ts` upgrade of a pending local `simpleMode` setting (device-local, harmless; `tags-4`'s hot file).
- Dropping `eventId` from the todo inputs, the assistant's `addTodo`, the connectors' tools or the todo URLs (the link, not the column).

## Notes

- `contract-migrations` (f107211cf, f355dfb11) is on `origin/staging` (checked 2026-11-29); production isn't live.
- The simple-mode columns default to false or are nullable, so the code on staging (which no longer names them) keeps working through the drop.
