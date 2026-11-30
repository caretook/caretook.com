# PRD: Contract migrations 3 (drop `todo.event_id`)

Topic `contract-migrations-3`. Backlog items B-1063 (drop the column, take `todo` off the replication whole-table list), B-1123 (the device schema, types and test fixtures). Plan: [`plans/contract-migrations-3-plan.md`](contract-migrations-3-plan.md). Before it: [`contract-migrations-2`](contract-migrations-2-prd.md) (50e7465e5, on `origin/staging`, checked 2026-11-29). It is the last of the three.

## Decisions

| Decision                                                                                                                                                      | Why                                                                                                                                               | Source                                             | Cost to change later                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------------- |
| `todo.event_id` and its FK are dropped                                                                                                                        | B-1063's own words; 0045 made its values link rows, nothing has written it since `contract-migrations`, and the Drizzle step (0057) is on staging | asked (a612, skeptic s161): waiting for the answer | high: a dropped column doesn't come back |
| An old client's `event_id` upload stays accepted and ignored (`serverSet` keeps it)                                                                           | an old device's queued upload must not be refused                                                                                                 | assumed                                            | low                                      |
| The todo inputs, the assistant's `addTodo`, the connectors' tools and the todo URLs keep `eventId`                                                            | it is the link, not the column                                                                                                                    | assumed                                            | low                                      |
| The tests that set the column by hand become tests that the upload is accepted and no link row is made; "the column stays as it was" and the FK's own test go | there is no column left to check                                                                                                                  | assumed                                            | low                                      |
| The two migration tests (0032's rename, 0045's backfill) put the column and FK back inside their rolled-back transaction                                      | they run old SQL that names the column; keeping them keeps the migrations tested                                                                  | assumed                                            | low                                      |
| No data migration and no backfill                                                                                                                             | preference: production has no data and staging is reset                                                                                           | preference                                         | low                                      |
| Seven slices, one over the usual six                                                                                                                          | test files are split so that no slice outgrows its budget; slices 1, 2, 4 and 5 are small test edits                                              | assumed                                            | low                                      |
| The topic waits for `quick-entry-4` and `code-health-7`                                                                                                       | `quick-entry-4` is running with `lib/assistant/` hot; `code-health-7` is ahead in the table and holds the `.sync.ts` files slices 4, 6 and 7 edit | assumed                                            | low: row order                           |

Skeptic (plan): go. Fixed: the `appointments.sync.ts` comment (slice 4); `code-health-7` in the row's `After`; slice 1 keeps a case's other assertions and names the helpers' fourth use and the header; slice 3's breakpoint; slice 7 no longer waits on 3. Declined: none.

## Problem

From the side of whoever runs Caretook's database and sync:

- `todo.event_id` is out of Drizzle, the streams and every server read, but still in the database with a foreign key. It keeps `todo` on the replication role's whole-table list.
- The device schema, the local types and the browser-test fixtures still carry the column, always null, and a test exception covers it.

## Solution

- **The column is gone from the database:** a migration drops it and its FK; `todo` leaves the whole-table list and is read column by column like other tables.
- **The device no longer has it:** the local schema, types, fixtures and the two exceptions go.

Nothing a member sees changes.

## User stories

1. As the operator, I want `todo.event_id` dropped, so that the database holds no column nothing reads. (B-1063)
2. As the operator, I want `todo` read by the replication role column by column, so that it reads only what the stream needs. (B-1063)
3. As a caretaker on an old app version, I want my todo uploads still accepted, so that my offline changes aren't refused. (B-1063)
4. As a developer, I want the device schema and types free of the old column, so that the schema checks need no exception. (B-1123)

## Implementation decisions

- **Migration** (one, hand-written, `--custom`; the snapshot already lacks the column): drop the constraint, then the column. `scrub_todo()` has not named the column since 0057.
- **The replication whole-table list** loses `todo` and its comment bullet; `user`, `note_document` and `timeline_entry` stay. The stream already lists every other `todo` column.
- **The upload registry** keeps `event_id` in the todo's `serverSet`.
- **Device planning of a new todo** returns the event id beside the row, not on it; `createTodo` and the quick-entry runner each write the link row from it. The local schema, `TodoRow` and `LocalTodo` lose the field.
- **The two test exceptions** (`DEVICE_ONLY_COLUMNS`, in the API's registry test and the browser-test fixture shape) empty out.
- **No API, screen, permission or stream change.**

## Testing decisions

- Integration tests: the roles guards (`roles.int.test.ts`: `SELECT *` as the replication role on every synced table, grants matching the list, one case that the column is gone); the todo services' and old-client upload tests stop reading the column; the 0032 and 0045 migration tests restore it inside their own transaction.
- Unit tests: the three-list agreement (`syncRegistry.test.ts`) passes with no exception for `todo`.
- Browser tests: existing todo tests pass with the fixtures' `eventId` gone.
- `pnpm datastore:generate` finds nothing to generate after the migration slice.

## Out of scope

- Dropping `eventId` from the todo inputs, the assistant, the connectors or the URLs (the link).
- Removing `event_id` from `serverSet` (old clients).

## Notes

- The drop is safe for code a rollback away: nothing on staging names the column.
- `note_document`, `user` and `timeline_entry` stay whole for their own reasons (`rolesSql.ts`).
