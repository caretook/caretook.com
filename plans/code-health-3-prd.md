# PRD: Code health 3 (shared helpers and the guards that keep them shared)

Topic `code-health-3`. Backlog items B-364, B-368, B-369, B-1055 (from the 2026-11-21 code review and code-health-2's cut). Plan: [`plans/code-health-3-plan.md`](code-health-3-plan.md).

## Decisions

| Decision                                                                                                                                                                                                                                                                                                                                                                    | Why                                                                                                                                                                                           | Source                                                    | Cost to change later              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | --------------------------------- |
| This topic lands each item's shared helper and its guard, with the files the guard still refuses listed as exceptions; the sweeps that empty those lists move to new items in three new follow-on topics: `code-health-6` (B-364's device SQL moves and row types), `code-health-7` (B-1055's sweeps and `todoService`'s upsert), `code-health-8` (B-368's comment rewrite) | the four items reach about 450 files; six slices of about four files can't hold them, and a guard that lists what is left stops the count growing while the sweeps wait                       | preference (a PRD stays small: cut into follow-on topics) | low: backlog moves                |
| `todoService`'s upsert onto `createIfAbsent` waits for `contract-migrations` (in `code-health-7`, after it)                                                                                                                                                                                                                                                                 | `todoService.ts` is `contract-migrations`' hot file while it runs                                                                                                                             | assumed                                                   | low                               |
| A service's savepoint inside a sync write stays; B-369's sync half lands as a statement budget (after the COUNT change, about six statements a PATCH, from seven) and dropping the savepoint goes to a new `fixes-perf` item needing its own design                                                                                                                         | the registry answers replayed DELETEs and `nothingUpdated` updates `applied` after a service's transaction failed with `notFound`; only the savepoint keeps those replays safe (skeptic s111) | assumed (skeptic s111)                                    | low: a test                       |
| `list` counts with a second query only when it pages; unpaged, `count` is the number of rows it read                                                                                                                                                                                                                                                                        | unpaged, every matching row is read, so the two are equal; no caller changes                                                                                                                  | assumed                                                   | low                               |
| The plan-reference guard fails only on comment lines last changed after a cutoff date (by `git blame`, on the files a branch changes), and the rule for loops lands with this plan in `docs/agents/loop.md`                                                                                                                                                                 | a fixed ceiling would fail other topics whose loops wrote such comments before they were told (skeptic s111); 381 files hold them today                                                       | assumed (skeptic s111)                                    | low: one test                     |
| The device refusal helpers (`refuse`, `invalid`) live beside `ActionResult` in core; `canWrite` beside `groupFor`                                                                                                                                                                                                                                                           | that's where their types and queries already are                                                                                                                                              | assumed                                                   | low                               |
| No behaviour change, no migration, no new dependency                                                                                                                                                                                                                                                                                                                        | a refactor topic; every existing test passes unchanged                                                                                                                                        | assumed                                                   | high if broken: it would be a bug |
| The guards are unit tests reading source, failing when an exception no longer needs listing                                                                                                                                                                                                                                                                                 | the prior art (`libLayout.test.ts`, `serviceLayout.test.ts`)                                                                                                                                  | assumed                                                   | low                               |

Skeptic: s111 sent it back (a no-savepoint sync write broke replayed DELETEs; a fixed comment ceiling would fail other topics' landings); both reworked. s112 went go; taken: the follow-on items filed at planning, slice 6's test project noted. Declined: a note for running topics on the comment guard (its failure message already says to reword the comment).

No question was asked: the cuts follow the standing preference, and nothing else is on the planner's _What to ask_ list.

## Problem

From the side of whoever works on Caretook's code:

- **Device reads are scattered.** About 52 raw SQL strings sit in 21 files outside the `*.sync.ts` device-query modules (search, the planner, entry, timeline and record pages), each with a hand-typed row type that nothing ties to the device schema. A renamed column type-checks and fails at run time.
- **Device writers repeat their refusals.** `refuse`, `invalid` and `canWrite` are written out again in about a dozen `*.sync.ts` writers; the services define `invalid` 25 times. A change to how a refusal reads must be made everywhere.
- **Comments point at plans.** About 500 comments in 381 files say "slice N" or "(xyz PRD)" instead of what the code does; they mean nothing once the plan is archived, and new ones keep coming.
- **Reads and sync uploads cost more round trips than they need.** Every `list` runs a second COUNT query, including the re-read after every `update`; a sync PATCH costs about seven round trips (a savepoint, the read, the update, the re-read, the count, the release), so a 100-op write is about seven hundred, serially.

## Solution

- **Device row types come from the device schema**, through one type helper, and the layout guard refuses device SQL outside `*.sync.ts` files and the sync plumbing (listing the files still to move).
- **One device refusal and one `canWrite`**, and **one service `invalid`**, each with a guard listing the files still to sweep.
- **No new plan-reference comments:** the rule for loops, and a guard that refuses such comment lines written after it.
- **Fewer round trips:** `list` skips the COUNT when it doesn't page (one fewer on every update's re-read, so on every sync PATCH), and a test holds the statement count of a sync PATCH, DELETE and write.

## User stories

1. As a developer reading a device query, I want its row type derived from the device schema, so that a renamed or retyped column fails the type check, not the screen (B-364).
2. As a reviewer, I want device SQL outside `*.sync.ts` refused, so that device queries stay in one kind of module and the list of files left to move only shrinks (B-364).
3. As a developer writing a device writer, I want one `refuse`, one `invalid` and one `canWrite`, so that refusals read the same everywhere (B-1055).
4. As a developer writing a service, I want one `invalid`, so that a validation error has one shape (B-1055).
5. As a reviewer, I want a new local `refuse`, `invalid` or `canWrite` in a device writer, or a new local `invalid` in a service, refused (B-1055).
6. As a reviewer, I want comments that name a slice or a PRD refused once loops have been told, so that comments say what the code does (B-368).
7. As a caretaker on a slow connection, I want my offline changes to upload in fewer round trips, so that they reach the others sooner (B-369).
8. As a developer, I want a list read that doesn't page to run one query, so that reads and the re-read after every update cost less (B-369).
9. As a developer changing the sync path, I want a test that fails when a PATCH costs more statements, so that the cost doesn't creep back (B-369).

## Implementation decisions

### Device row types (B-364)

- A type helper beside the device schema: given a device table and a list of its SQL column names, the row type a raw query returns (snake_case keys, each column's type and nullability as the schema declares it). `SELECT *` rows take every column.
- A query module types its rows with it and deletes the hand-typed row type; a query that computes a column (`COUNT(*) AS n`, a join's alias) adds that column to the derived type.

### The device SQL guard (B-364)

- The layout guard scans every source file under `apps/web/app/` (not only `lib/`) and refuses SQL (a string or template holding `SELECT `, `INSERT INTO`, `UPDATE … SET` or `DELETE FROM`) outside `*.sync.ts` files, the sync plumbing and tests.
- The files that still hold SQL are listed as exceptions, and the guard fails when a listed file no longer needs it.

### The device refusals (B-1055)

- `refuse(error, issues?)` and `invalid(message, zodLikeError)` beside `ActionResult` in core: the refusal shape every writer returns today (`ok: false`, the error, the issues with dotted paths).
- `canWrite(db, groupId)` beside `groupFor`: true when the device's role in the group is a writer role.
- A guard refuses a `*.sync.ts` file that defines its own `refuse`, `invalid` or `canWrite`, listing the files still to sweep.

### The services' one `invalid` (B-1055)

- One `invalid` for the services: given the service's invalid error code and a Zod error (or its issues), the error each service builds today, with the same code and issues. Byte for byte the same error.
- The services guard refuses a service that defines its own `invalid`, listing those still to sweep.

### The plan-reference guard (B-368)

- The rule for loops (comments never name a slice, a PRD or a plan) lands in `docs/agents/loop.md` with this plan.
- A test finds comment lines in `apps/`, `packages/` and `scripts/` source naming a slice (`slice 3`) or a PRD (`(timeline PRD)`, `the free-limits PRD`), and fails on each one last changed after a cutoff date (by `git blame`, run on the files the branch changes against `dev` and the uncommitted ones). Older lines pass, so other topics' landings and `dev` syncs never fail on comments written before the rule; it prints the total the `code-health-8` sweep lowers. Plans and docs are not scanned.

### Fewer round trips (B-369)

- **`list`:** the COUNT runs only when the read pages (`paginate` given); otherwise `count` is the length of the rows read. The return shape is unchanged.
- **The savepoint stays:** a service's own `withTransaction` inside a sync write keeps its savepoint. The registry answers a replayed DELETE (and a tag DELETE, and a `nothingUpdated` update) `applied` after the service's transaction failed with `notFound`; without the savepoint those replays would fail the write or keep partial writes. Dropping it is a new `fixes-perf` item.
- **A statement budget:** an integration test counts the statements one sync PATCH, one DELETE, one replayed DELETE and a ten-op write send, fails above the counts after the COUNT change, and lists the statements it saw.

## Testing decisions

- **No existing test changes.** The service and sync integration tests (`packages/api/src/sync*.int.test.ts`, `packages/data/src/services/*.int.test.ts`) prove the behaviour is kept; the component tests of the pages whose queries move prove the screens.
- **Guards:** unit tests reading source (prior art: `apps/web/app/libLayout.test.ts`, `packages/data/src/services/serviceLayout.test.ts`): each fails on a new offender and on a stale exception.
- **The refusal helpers:** unit tests of their shapes, in the device guard's test file.
- **`list`:** an integration test through a real model that an unpaged list runs one statement and a paged one two, with the same counts as before (prior art: `packages/data/test/fixtures.ts`).
- **The statement budget:** an integration test through `sync.upload` (prior art: `packages/api/src/syncWrites.int.test.ts`).
- **The row types:** the type check (`pnpm typecheck`) is the test.
- No end-to-end or browser checks: nothing a screen does changes.

## Out of scope

- Moving the rest of the device SQL and deriving the rest of the row types (`code-health-6`, new items).
- The device writers and services still listed by the guards, the FormData reads that skip `formString`, the group routes' identical `shouldRevalidate`, and `todoService`'s upsert onto `createIfAbsent` (`code-health-7`, new items; the upsert after `contract-migrations`).
- Rewriting the existing plan-reference comments (`code-health-8`, a new item).
- Running a sync write's ops in parallel: they keep their order.
- Dropping a service's savepoint inside a sync write (a new `fixes-perf` item: it needs a design that keeps replayed DELETEs applied).

## Notes

- The counts above are the planner's on 2026-11-28 (the review's were a reviewer's reading): SQL outside `*.sync.ts` in 21 files (`loadSearch.ts` 12, `upcomingQueries.ts` 6, `loadEntry.ts` 4, the rest 1 to 3), 84 hand-typed row types, local `refuse`/`invalid`/`canWrite` in 12 device writers, 25 local `invalid`s in services, 509 "slice N" comment lines in 381 files and about 190 PRD-name ones. Each slice re-derives its list on its base.
- `lib/medications/` and `routes/app/groups/medications/` are `med-intervals`' hot files (planned): no slice here edits them; the guards list them.
