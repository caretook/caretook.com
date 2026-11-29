# Plan: Code health 6

> Source PRD: [`plans/code-health-6-prd.md`](code-health-6-prd.md). User-story numbers (US) refer to it. Backlog item B-1074 (and the row types of the queries it moves, from B-1075). Topic `code-health-6`. Cut at planning to `code-health-9` (after `med-intervals`): B-1086 (the last four listed files: the member looks and the invite card, the medication loader and the pass route) and B-1075 itself (the remaining row types and their guard).

## Status

**From the user:** none yet.

**Landing mode:** run everything through (started run-through by the dispatcher, 2026-11-28): start every ready slice, land each green wave, ask only real questions via `risa ask`.

**Models:** every slice on opus (each moves queries and derives row types: real logic).

**Wave 1: landed** in dev through PR #379 (2026-11-28, tier components, Codex clean; CI run 46213805496 a flake outside the branch, filed B-1097). Slice 1 merged 6b730bdc8; its worktree removed. Docs folded (live-notes.md `readNoteStart`, layout.md shared reads). Report filed (ask a472); to-test file `to-test/2026-11-28-2111-code-health-6.md`.

**Wave 2: starting** (2026-11-28, new orchestrator session): backlog ingested (B-1098 filed, fixes-nit: `readCarePeriodPage` onto `readNoteStart`), dev synced (b05a6b30d, CI lists only, no recheck). All five merged in plan order (one `SQL_EXCEPTIONS` conflict at slice 3, resolved keeping every deletion; the list is now exactly the four code-health-9 files). Agents idle, waiting for CI failures. Wave CI green (components, run 46215673051 on dbc3355d). Slice worktrees removed. Dev sync: no merge needed. Browser checks 3/3 pass (phase2, roundtrip, live-notes). PR #380 open; Codex review waiting. Docs: wave 1 already folded what wave 2 needs (layout.md device SQL rule and shared reads, live-notes.md `readNoteStart` for every loader); no stale paths in docs. B-1074 marked done. Slice notes: 5 and 3 added null guards where schema-typed rows are nullable (`toLearnedEntry`, `removableEntry`, `contactsByEntry`; no real-row change); 2 and 3 each added a check-areas `-` rule for their new module. Resolve `libLayout.test.ts` `SQL_EXCEPTIONS` merges by keeping every deletion.

| Slice | Wave | State  | Merge into `prd/code-health-6` (slice commits) |
| ----- | ---- | ------ | ---------------------------------------------- |
| 1     | 1    | merged | 6b730bdc8 (75ce7e84d, d7c108373)               |
| 2     | 2    | merged | ebc2fa9c2 (dce895a58)                          |
| 3     | 2    | merged | 64621556a (fdf2429d5)                          |
| 4     | 2    | merged | 421dad75d (f010c3c88)                          |
| 5     | 2    | merged | cf381781e (215048fe0)                          |
| 6     | 2    | merged | 4937a855c (7f2d83c12)                          |

**Backlog:** claim B-1074 when slice 1 starts and `risa backlog done` it when the last slice merges. B-1075 has moved to `code-health-9`: this topic derives only the row types of the queries it moves.

## Architectural decisions

Durable decisions every slice follows:

- **No behaviour change, no migration, no new dependency.** Every existing test passes unchanged (import paths of moved modules aside, and a moved module's test moving with it); a query, an order or a result that would differ means stop and tell the orchestrator.
- **SQL lives in `lib/<area>/*.sync.ts`.** A moved query goes to a device-query module in its area; a new module where the natural one is another topic's hot file (`lib/search/search.sync.ts` is `tags-4`'s; nothing here goes into `lib/medications/`).
- **Rows typed from the schema.** Each moved query's row type is `DeviceRow<typeof table, "col" | …>` from `apps/web/app/lib/sync/schema.ts` (every column for `SELECT *`; a computed column or join alias added to the derived type); the hand-typed row type it replaces goes. Rows of queries this topic doesn't move stay as they are (`code-health-9`).
- **Move whole or move the SQL.** A file that is nearly all query builders moves whole (`git mv`, its test with it) and its importers change only their import lines; a file with screen logic keeps it and loses only its SQL. No re-export shims. Slices 3 and 5 so touch about nine files each, most of them import lines only (listed in their Build).
- **The guard's list only shrinks.** Each slice takes its files off `SQL_EXCEPTIONS` in `apps/web/app/libLayout.test.ts`; the orchestrator keeps every removal when wave 2's merges meet there.
- **Comments say what the code does** (code-health-3's plan-reference guard): no comment names a slice, a PRD or this plan.
- **Loops don't edit AGENTS.md or existing docs.** The orchestrator folds the docs at landing (below).

## How to run this plan

- **Waves:** (1) → (2, 3, 4, 5, 6). Slice 1 lands the two shared reads (the live-note start, the tagged-record ids) that slices 2, 4 and 6 call.
- **Gates:** the tier the check plan proposes; no browser checks (nothing a screen does changes).
- **Shared files inside wave 2:** only `apps/web/app/libLayout.test.ts`, each slice deleting its own lines from `SQL_EXCEPTIONS` (resolve by keeping every deletion). Otherwise each slice owns its files: slice 2 the search route folder's three files and the new `lib/search/searchPage.sync.ts`; slice 3 the planner's two query files and the new `lib/appointments/upcomingQueries.sync.ts` (and the import lines of their importers, including `routes/app/groups/timeline/easyUpcoming.ts`); slice 4 the entry route's three files and the new `lib/timeline/entryPage.sync.ts`; slice 5 the timeline's two row files, the entry sheet route and `lib/timeline/timeline.sync.ts`; slice 6 the todo loader, the new-todo route and `lib/todos/todos.sync.ts`.
- **Other topics' hot files:** none running is touched (`care-booklet`, `code-health-5`). Planned: `tags-4` has the planner folder and `loadSearch.ts` (slices 2, 3), `i18n` has `components/` (slice 1's `useLinkSearch.ts`): this topic lists them as hot, so the dispatcher orders them.
- **Docs at landing (the orchestrator):** `docs/layout.md` (or `docs/domain/components.md`, wherever code-health-3 put the device-SQL rule): the live-note start and the tagged-record ids as the shared reads, and that a screen's queries live in `lib/<area>/*.sync.ts`. `docs/domain/live-notes.md`: the live-note start.
- **When it's done:** check that `SQL_EXCEPTIONS` lists exactly the four files B-1086 names, each with "moves in code-health-9".

---

## Slice 1: The shared live-note start and tagged-record ids

Stack: no · Reads: docs/layout.md, docs/domain/live-notes.md, docs/domain/tags.md · Tests: component · Check: apps/web/app/libLayout.test.ts

**Backlog:** B-1074. **User stories:** 1, 2, 3, 4, 5.

**What to build**

- In `apps/web/app/lib/live-notes/notes.sync.ts`: new `readNoteStart(db, documentId, groupId)` returning `{ hasDocument, initial: NoteDocParts }`, the two reads the loaders run today (`note_document` by id and group, then its `note_update` rows when there is one), rows typed with `DeviceRow`.
- In `apps/web/app/lib/tags/tags.sync.ts`: new `taggedRecordIdsQuery(groupId, tagIdsJson)`, a `LocalQuery` for `SELECT id FROM record_tag WHERE group_id = ? AND tag_id IN (SELECT value FROM json_each(?)) ORDER BY id`.
- `apps/web/app/routes/app/groups/provider/loadProvider.ts` `loadProvider`: onto `readNoteStart`; its two queries go.
- `apps/web/app/components/todos/useLinkSearch.ts`: its live query runs the new tagged-record ids query.
- In `apps/web/app/libLayout.test.ts` `SQL_EXCEPTIONS`: drop the provider loader and the link search; the four files `code-health-9` moves (the member looks hook, the invite card, the medication loader, the pass route) get the reason "moves in code-health-9".

**Acceptance criteria**

- [ ] The layout test passes without the two files on its list.
- [ ] The provider page's component tests (`routes/app/groups/provider/provider.browser.test.tsx`) and the link search's (`components/todos/linkToBox.browser.test.tsx`) pass unchanged; `pnpm typecheck` passes; `risa check` passes.

**Blocked by:** nothing. **Blocks:** 2, 3, 4, 5, 6.

## Slice 2: The search page's queries

Stack: no · Reads: docs/layout.md, docs/domain/search.md · Tests: component · Blocked by: 1 · Check: apps/web/app/routes/app/groups/search/search.browser.test.tsx

**Backlog:** B-1074. **User stories:** 1, 2, 3, 5.

**What to build**

- `apps/web/app/routes/app/groups/search/loadSearch.ts`: `providerResultsSql` and the reads `loadSearch` runs move to new `apps/web/app/lib/search/searchPage.sync.ts`, rows typed from the schema (`ProviderResultRow` derived, its `practice_name` alias added); `loadSearch` keeps shaping results (`toProviderResult`, the result types) and calls the new module.
- `apps/web/app/routes/app/groups/search/useEasyOpened.ts` `useEasyOpened`: its reads move to the same new module.
- `apps/web/app/routes/app/groups/search/useSearchPage.ts`: its live query runs slice 1's tagged-record ids query.
- Take the three files off `SQL_EXCEPTIONS`.

**Acceptance criteria**

- [ ] The layout test passes without the three files; the search route's component tests (`search.browser.test.tsx`, `searchTags.browser.test.tsx`, `easyResultSheet.browser.test.tsx` and the rest of the folder) pass unchanged; `risa check` passes.

**Blocked by:** 1. **Blocks:** nothing.

## Slice 3: The planner's queries

Stack: no · Reads: docs/layout.md, docs/domain/appointments.md, docs/domain/todos.md · Tests: unit, component · Blocked by: 1 · Check: apps/web/app/routes/app/groups/planner/planner.browser.test.tsx

**Backlog:** B-1074. **User stories:** 1, 2, 3.

**What to build**

- `git mv` `apps/web/app/routes/app/groups/planner/upcomingQueries.ts` to new `apps/web/app/lib/appointments/upcomingQueries.sync.ts`, and its test to new `apps/web/app/lib/appointments/upcomingQueries.sync.test.ts`.
- `apps/web/app/routes/app/groups/planner/upcomingContact.ts`: `contactsQuery` and `ContactRow` move into the new module (its pure helpers stay); its test imports the query from there.
- The row types `PastTextRow`, `RescheduledTargetRow` and `ContactRow` are derived from the schema.
- Importers change their import lines only: the planner's data hook and loader, and the timeline's easy upcoming module and its test.
- Take the two files off `SQL_EXCEPTIONS`.

**Acceptance criteria**

- [ ] The layout test passes without the two files; the moved query test, the contact test and the planner's component tests pass unchanged but for imports; `risa check` passes.

**Blocked by:** 1. **Blocks:** nothing.

## Slice 4: The entry page's queries

Stack: no · Reads: docs/layout.md, docs/domain/timeline.md, docs/domain/live-notes.md · Tests: component · Blocked by: 1 · Check: apps/web/app/routes/app/groups/entry/entry.browser.test.tsx

**Backlog:** B-1074. **User stories:** 1, 2, 3, 4.

**What to build**

- `apps/web/app/routes/app/groups/entry/loadEntry.ts`: `entrySql` and the provider check move to new `apps/web/app/lib/timeline/entryPage.sync.ts`, rows typed from the schema; `loadEntry` reads the note start through slice 1's `readNoteStart` (by id and the entry's group: the added `group_id = ?` is the one expected query difference, the same row since a document shares its entry's group). The entry route's live-entry hook imports `entrySql` from the new module.
- `apps/web/app/routes/app/groups/entry/EntryCancelledBanner.tsx`: `TARGET_SQL` moves to the new module.
- `apps/web/app/routes/app/groups/entry/EntryWithRow.tsx`: `pendingProvidersQuery` moves to the new module.
- Take the three files off `SQL_EXCEPTIONS`.

**Acceptance criteria**

- [ ] The layout test passes without the three files; the entry route's component tests (`entry.browser.test.tsx`, `entryWithRow.browser.test.tsx`, `entryDraft.browser.test.tsx` and the rest) and `entryPage.test.ts` pass unchanged; `risa check` passes.

**Blocked by:** 1. **Blocks:** nothing.

## Slice 5: The timeline's queries

Stack: no · Reads: docs/layout.md, docs/domain/timeline.md, docs/domain/assistant.md · Tests: unit, component · Blocked by: 1 · Check: apps/web/app/routes/app/groups/timeline/timelineSummaries.browser.test.tsx

**Backlog:** B-1074. **User stories:** 1, 2, 3.

**What to build**

- `git mv` `apps/web/app/routes/app/groups/timeline/daySummaryRows.ts` to new `apps/web/app/lib/timeline/daySummary.sync.ts`. Its import of `baselineStart` from the route's `apps/web/app/routes/app/groups/timeline/daySummary.ts` would make `lib/` import a route: `baselineStart` moves into `apps/web/app/lib/timeline/timelineDays.ts`, and `daySummary.ts` and its test import it from there.
- `git mv` `apps/web/app/routes/app/groups/timeline/easyRows.ts` to new `apps/web/app/lib/timeline/easyEntries.sync.ts`; its row types `LearnedRow` and `LastEntryRow` are derived from the schema (the computed `types` column added).
- Importers change their import lines only: the timeline's data hook, rows module, remove-last module, easy-tiles hook and remove-last button (and any test importing them).
- `apps/web/app/routes/app/groups/timeline/edit/route.tsx`: its `entrySql` and `liveEntrySql` move into `apps/web/app/lib/timeline/timeline.sync.ts`, or the route uses an equal query already there.
- Take the three files off `SQL_EXCEPTIONS`.

**Acceptance criteria**

- [ ] The layout test passes without the three files; the timeline's summaries, easy-tiles and sheet component tests and `daySummary.test.ts`, `removeLast.test.ts` pass unchanged but for imports; `risa check` passes.

**Blocked by:** 1. **Blocks:** nothing.

## Slice 6: The todo pages' queries

Stack: no · Reads: docs/layout.md, docs/domain/todos.md, docs/domain/live-notes.md · Tests: component · Blocked by: 1 · Check: apps/web/app/routes/app/groups/todo/todo.browser.test.tsx

**Backlog:** B-1074. **User stories:** 1, 2, 3, 4.

**What to build**

- `apps/web/app/routes/app/groups/todo/loadTodo.ts` `loadTodo`: onto `readNoteStart` (slice 1); any other read it runs moves into `apps/web/app/lib/todos/todos.sync.ts`.
- `apps/web/app/routes/app/groups/todos/new/route.tsx` `clientLoader`: its prefill read (an entry's id and kind) becomes a query in the todos module, its row typed from the schema.
- Take the two files off `SQL_EXCEPTIONS`.

**Acceptance criteria**

- [ ] The layout test passes without the two files; the todo page's component tests (`todo.browser.test.tsx`, `todoLinks.browser.test.tsx`, `todoPage.test.ts`) and the todos folder's (`todos.browser.test.tsx`) pass unchanged; `risa check` passes.

**Blocked by:** 1. **Blocks:** nothing.
