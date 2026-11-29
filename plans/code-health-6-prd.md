# PRD: Code health 6 (device SQL into the device-query modules)

Topic `code-health-6`. Backlog item B-1074 (cut from B-364 by code-health-3), with the row types of the queries it moves from B-1075; the rest of B-1075 and the new B-1086 (the last four files) are `code-health-9`'s. Plan: [`plans/code-health-6-plan.md`](code-health-6-plan.md).

## Decisions

| Decision                                                                                                                                                                                                                                                                                                                                                                         | Why                                                                                                                                                                                  | Source                                                    | Cost to change later              |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- | --------------------------------- |
| This topic moves the SQL out of 15 of the 19 files code-health-3's guard lists, and derives the row types of the queries it moves; the last four files (the member looks and the invite card, the medication page and the pass route) and the rest of B-1075's row types (about 70, with a guard for them) move to a new follow-on topic, `code-health-9`, after `med-intervals` | 19 files and about 84 row types in about 60 files don't fit six slices of about four files; the medication files' natural homes are in `lib/medications/`, `med-intervals`' hot area | preference (a PRD stays small: cut into follow-on topics) | low: backlog moves                |
| Every slice removes its own files from the guard's one exception list, and the orchestrator keeps every removal when merges meet in it                                                                                                                                                                                                                                           | the list is the guard's only record of what's left; a conflict there is lines deleted on both sides, the orchestrator's routine shared-file merge                                    | assumed                                                   | low                               |
| Two shared reads land first: the live-note start (a record's note document and its updates, read today in five loaders) and the tagged-record ids (the same query in the search page and the link search)                                                                                                                                                                        | one query each instead of five and two copies; later slices call them                                                                                                                | assumed                                                   | low                               |
| A moved query lives in a new `*.sync.ts` module in its area (`searchPage`, `upcomingQueries`, `entryPage`, `daySummary`, `easyEntries`) rather than in a running or planned topic's hot `*.sync.ts` file (`search.sync.ts` is `tags-4`'s)                                                                                                                                        | a new file can't conflict with their edits                                                                                                                                           | assumed                                                   | low: a rename                     |
| A file that is nearly all query builders moves whole (with its test) and its importers change only their import lines; a file with screen logic keeps it and loses only its SQL                                                                                                                                                                                                  | the smallest diff for each; import-only edits are mechanical, so a slice of about four real changes may touch a few more files                                                       | assumed                                                   | low                               |
| The live-note start always reads the document by its id and its group                                                                                                                                                                                                                                                                                                            | every record's document shares its record's group, so the entry page (which reads by id alone today) gets the same row                                                               | assumed                                                   | low                               |
| The day-summary rows' `baselineStart` (a pure date helper in a route module today) moves into the timeline area's days module, so the moved device-query module doesn't import from `routes/`                                                                                                                                                                                    | `lib/` reads no route module (one old exception aside)                                                                                                                               | assumed (skeptic s116)                                    | low                               |
| No behaviour change, no migration, no new dependency                                                                                                                                                                                                                                                                                                                             | a refactor topic; every existing test passes unchanged                                                                                                                               | assumed                                                   | high if broken: it would be a bug |

No question was asked: the cut follows the standing preference, and nothing else is on the planner's _What to ask_ list.

Skeptic: s116 went go; taken: `baselineStart` moves to `lib/` (no lib-to-route import), the bigger slices' file counts written out, slice 1's tests field, B-1075 moved to `code-health-9` with B-1086 filed, the entry page's group filter named as the one expected query difference. Declined: splitting the entry sheet route out of slice 5 (two short queries; a seventh slice costs more than it saves).

## Problem

From the side of whoever works on Caretook's code:

- **Device reads are scattered.** Code-health-3's layout guard lists 19 files outside the `*.sync.ts` device-query modules that still hold SQL (the search page, the planner, the entry page, the timeline, the record pages). A reader looking for what a screen reads has to search route files as well as `lib/`.
- **Their rows are typed by hand.** Each of those queries has a row type written out beside it that nothing ties to the device schema: a renamed or retyped column type-checks and fails at run time.
- **The same reads are written out again.** Five loaders read a record's live-note start (its document and updates) with the same two queries; two screens read tagged-record ids with the same query.

## Solution

- The SQL in 15 of the listed files moves into device-query modules in their areas; the guard's exception list loses each file as it goes, so the list only shrinks.
- Each moved query's row type is derived from the device schema with code-health-3's `DeviceRow` helper.
- One live-note start read and one tagged-record ids query, used everywhere they are read today.
- The last four files and the remaining row types are a follow-on topic, `code-health-9`.

## User stories

1. As a developer, I want a screen's device queries in its area's `*.sync.ts` module, so that I find what a screen reads in one kind of place (B-1074).
2. As a reviewer, I want the guard's exception list to lose each file that no longer holds SQL, so that the list only shrinks (B-1074).
3. As a developer, I want the rows of the moved queries typed from the device schema, so that a renamed or retyped column fails the type check, not the screen (B-1074; the rest of the row types are B-1075, in `code-health-9`).
4. As a developer, I want one read of a record's live-note start, so that the entry, provider and todo pages (and later the medication page) read it the same way (B-1074).
5. As a developer, I want one tagged-record ids query, so that the search page and the link search ask the same question the same way (B-1074).
6. As a caretaker, I want every screen to work exactly as before, so that a code tidy-up costs me nothing (B-1074).

## Implementation decisions

### The guard's exception list

- Each slice takes its files off the list in the app's layout guard once they hold no SQL (the guard already fails on a listed file with none left); the files `code-health-9` moves get the reason "moves in code-health-9" in the first slice.

### The live-note start

- In the live-notes device-query module: given the database, a document id and its group, the record's note start: whether it has a document, and the snapshot and updates the editor starts from (the shape the loaders return today as `hasDocument` and `initial`). Rows typed from the device schema.
- The provider, entry and todo loaders call it; their two queries each go. (The medication loader moves in `code-health-9`; the care-period module may adopt it in that topic.)

### The tagged-record ids query

- In the tags device-query module: given a group and a JSON list of tag ids, the query for the ids of the record tags with those tags, ordered by id (the query both screens run today). The search page and the link search run it through the live query as before.

### The moves

- **The search page:** the search loader's SQL builders and reads, and the easy-mode opened result's reads, move to a new search-page module in the search area; the loader keeps shaping results.
- **The planner:** the upcoming-queries module moves whole into the appointments area as a device-query module (its test moves with it); the contact query and its row move from the upcoming-contact module into it; the contact module keeps its pure helpers.
- **The entry page:** the entry loader's queries, the cancelled banner's target query and the with-row's pending providers query move to a new entry-page module in the timeline area; the loader uses the live-note start.
- **The timeline:** the day-summary rows module and the easy rows module move whole into the timeline area as device-query modules; the entry sheet route's two queries move into the timeline module or reuse an equal query there.
- **The records:** the todo loader's reads (through the live-note start) and the new-todo route's prefill read move into the todos module.
- Each moved query's row type is `DeviceRow<typeof table, "col" | …>` (every column for `SELECT *`), with a computed column (`count(*) AS n`, a join's alias) added to the derived type; the hand-typed row type goes.

## Testing decisions

- **No existing test changes** beyond import paths of moved modules and a moved module's test moving with it. The pages' component tests prove the screens: search, planner, entry, timeline, todo, provider and the link search.
- **The guard** (`apps/web/app/libLayout.test.ts`) is the test of the moves: each slice's files come off its list.
- **The row types:** the type check (`pnpm typecheck`) is the test.
- **The shared reads:** covered by the provider page's and the link search's component tests (the first callers) and later by the entry and todo pages'; no new test file.
- No end-to-end or browser checks: nothing a screen does changes.

## Out of scope

- The member looks hook and the invite card (care groups), the medication page loader and the pass route: `code-health-9`, B-1086.
- The rest of the hand-typed device row types and a guard that refuses new ones: `code-health-9` (B-1075 moves there).
- The care-period module adopting the live-note start: `code-health-9`, with the medication loader.
- Device writers' local refusals, services' local `invalid`s: `code-health-7`.

## Notes

- The planner's counts on 2026-11-28: 19 files listed (`loadSearch.ts` 12 queries, `upcomingQueries.ts` 6, `loadEntry.ts` 4, the rest 1 to 3); about 111 type aliases named `…Row` under `apps/web/app/`, about 84 of them device rows (code-health-3's count). Each slice re-derives its list on its base.
- Hot files of other topics: `tags-4` (planned) has the planner folder, the search loader and `search.sync.ts`; `med-intervals` (planned) has `lib/medications/` and the medications routes; `i18n` (planned, alone) has `components/`. Nothing here edits `search.sync.ts` or `lib/medications/`; the planner, search and link-search files are in this topic's hot list, so the dispatcher orders them.
