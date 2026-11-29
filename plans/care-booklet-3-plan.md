# Plan: More care booklet sheets

> Source PRD: [`plans/care-booklet-3-prd.md`](care-booklet-3-prd.md). User-story numbers (US) refer to it. Items B-1025, B-1027, B-1029, B-1030, B-1033. Topic `care-booklet-3`, after `care-booklet` and `med-intervals`.

## Status

**Landing mode:** run everything through (started run-through by the dispatcher): start every ready slice, land each green wave, ask only real questions via `risa ask`.

**From the user:** (none yet)

**Now:** waves 1 and 2 green (run 46310997925, a2d903f1); slice worktrees removed; dev synced (3e6d1f88, brought migration 0059); recheck green (run 46311724168, de505c88); PR #446 open; Codex out of credits (review exit 4): landing --no-review per run-through; booklet.md updated; preview at http://localhost:6273. No browser checks map to the changes (wave 1's brake run 46309868518 fixed: plan format, slice 5's test fix 919248784). Slice 4 moved visit prep's `SectionPreview` into a shared `components/visitPrep/VisitPrepLines.tsx` (one display; note in appointments.md at landing). Easy roles get Not found on the whole booklet route (existing). Pages hold no SQL (`libLayout.test.ts`).

| Slice | Wave | State  | Merge into `prd/care-booklet-3` (slice commits) |
| ----- | ---- | ------ | ----------------------------------------------- |
| 1     | 1    | merged | 5ce460f47 (384535a77, b1684b421, b9e4eadd7)     |
| 2     | 1    | merged | 0765d2ece (e0ac07a7a, f493c0b28)                |
| 3     | 2    | merged | 73804098b (40190c1a7)                           |
| 4     | 2    | merged | 9a4272aa8 (19ace4632, 9667f668e, fdb577fdc)     |
| 5     | 1    | merged | 31b3947c2 (f3b4d0aa9)                           |

**Backlog:** claim B-1025 with slice 1, B-1030 with slice 2, B-1027 with slice 3, B-1029 with slice 4, B-1033 with slice 5; `risa backlog done` each after its slice merges.

## Architectural decisions

Durable decisions every slice follows:

- **One page contract:** every page is one file in `apps/web/app/routes/app/groups/booklet/pages/` exporting `page: BookletPage<T>` with its reserved order (PRD _The page contract (unchanged but for one prop)_). Only slice 5 edits the contract (`apps/web/app/lib/booklet/booklet.ts`) and the route; only slice 2 edits an existing page (the todo sheet, onto the shared write-in parts).
- **One write-in look:** the marks line, blank write-in lines and rows, the tick box and the medication change rows are shared parts in `apps/web/app/routes/app/groups/booklet/WriteIn.tsx` (slice 2), beside `BookletPageHeader.tsx`. Every write-in page uses them; none builds its own.
- **Local data only:** pages read the device's copy through existing `lib/` queries and loaders and keep lists live with `useLiveQuery` seeded from `load`. Import from `lib/medications/`, `lib/appointments/`, `lib/timeline/`, `lib/todos/` and `@caretook/data`, never edit them (`lib/medications/` and the medications schema folder are `med-intervals`' hot files). No server call, schema change, migration or dependency.
- **Who sees a page:** every new page `visible: () => true` (PRD _Decisions_).
- **Tests sit beside the route**, one file per slice, named in its `Check:`; each asserts only its own pages' entries, never the whole checklist.
- **Loops don't edit docs.** At landing the orchestrator updates `docs/domain/booklet.md` (new pages, ids, order numbers in use, the `pages` prop, the shared write-in parts).

## How to run this plan

- **Wave 1:** slices 1, 2 and 5 at once (schedule, medication changes with the shared write-in parts, cover). No two share a file: slice 2 alone touches `WriteIn.tsx` and `pages/todos.tsx`, slice 5 alone `booklet.ts` and `route.tsx`.
- **Wave 2:** slices 3 and 4 (Timeline, visit notes), both on slice 2's shared parts; they share no file.
- **Gates:** each slice's `Check:` and `risa check`; the wave gate runs the component tests of `apps/web/app/routes/app/groups/booklet/`.

## Slice 1: The schedule sheet

Stack: no · Reads: docs/domain/booklet.md, docs/domain/components.md, docs/domain/medications.md, docs/domain/appointments.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/booklet/schedulePage.browser.test.tsx (new)

**User stories:** 3, 4, 12.

**Build** (PRD: _The pages_, "Schedule"):

- `apps/web/app/routes/app/groups/booklet/pages/schedule.tsx` (new; id `schedule`, order 75, portrait, `marks: null`) with its pure `scheduleSheet(...)`: Med times in time order with their current medications and amounts, other set-time slots by clock time, interval and as-needed medications in words (`scheduleText`, imported); Events from now to 14 days ahead in the recipient's zone by day (`upcomingOrderIn`, `timeRange` from `lib/appointments`), cancelled left out, with place and providers. `load` through existing medication, Med time and Event queries; live in the `Sheet`.

**Acceptance criteria** (`apps/web/app/routes/app/groups/booklet/schedulePage.browser.test.tsx` (new)):

- [ ] With seeded Med times (Morning 08:00, Evening 20:00) and medications on them, the sheet lists each Med time in order with its medications and amounts; a medication at its own clock time, an every-few-hours one and an as-needed one each appear in words.
- [ ] Events in the next 14 days appear by day, soonest first, all-day first in a day, with time range, place and provider; a cancelled one and one 20 days out don't.
- [ ] With no Events, the "No Events" line shows; the page is in the checklist for a viewer and an easy viewer.

**Blocks:** none.

## Slice 2: The medication changes sheet and the shared write-in parts

Stack: no · Reads: docs/domain/booklet.md, docs/domain/components.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/booklet/medicationChangesPage.browser.test.tsx (new)

**User stories:** 11, 12.

**Build** (PRD: _The pages_, "Medication changes"; _Decisions_ row on the changes sheet):

- `apps/web/app/routes/app/groups/booklet/WriteIn.tsx` (new): `MarksLine` (the `data-booklet-marks` paragraph), `TickBox`, `WriteInLines({ count })` (blank lines, `data-booklet-write-lines`; the todo sheet's blank table rows keep their own `data-booklet-write-in` rows), and `MedicationChangeRows({ count })` (Date, New / Changed / Stopped boxes, Medicine and strength, Dose and when, Who ordered it, Initials; `data-med-change-row`), lifted from the todo sheet's inline marks line, box and blank rows.
- `apps/web/app/routes/app/groups/booklet/pages/todos.tsx` `TodosSheet`: uses `MarksLine` and `TickBox` (same markup and `data-` attributes, so the todo sheet's own test still passes unchanged).
- `apps/web/app/routes/app/groups/booklet/pages/medicationChanges.tsx` (new; id `medication-changes`, order 110, portrait, with `marks` saying a member confirms each change): `MarksLine` and about ten `MedicationChangeRows`; `load` returns nothing.

**Acceptance criteria** (`apps/web/app/routes/app/groups/booklet/medicationChangesPage.browser.test.tsx` (new)):

- [ ] The medication changes sheet has its marks line and its write-in rows, each with the three boxes and the columns.
- [ ] It is in the checklist for every role and prints alone when ticked alone.
- [ ] The todo sheet's marks line and tick boxes still render (its own test file, run unchanged).

**Blocks:** 3, 4.

## Slice 3: The Timeline sheet

Stack: no · Reads: docs/domain/booklet.md, docs/domain/components.md, docs/domain/timeline.md · Tests: component · Blocked by: 2 · Check: apps/web/app/routes/app/groups/booklet/timelinePage.browser.test.tsx (new)

**User stories:** 5, 6, 7, 12.

**Build** (PRD: _The pages_, "Timeline"; _Decisions_ rows on the Timeline sheet):

- `apps/web/app/routes/app/groups/booklet/pages/timeline.tsx` (new; id `timeline`, order 80, landscape, with `marks`): `MarksLine`; the key (active symptom names from `symptomTypesQuery`, alphabetical, live; the 0–10 scale; temperature in the account's unit); about ten blank rows of Time, Pain (0–10), Temperature, Blood pressure, Meals, Fluids, Symptoms and notes, Initials (`data-timeline-row`, a `data-timeline-cell` per column); then the Shift handoff box (`data-timeline-handoff`: from, to, time, and `WriteInLines`).

**Acceptance criteria** (`apps/web/app/routes/app/groups/booklet/timelinePage.browser.test.tsx` (new)):

- [ ] The sheet lists the group's active symptom names, not an archived one.
- [ ] Its rows have the eight columns; the handoff box and the marks line are there; the page is landscape.
- [ ] It is in the checklist for every role.

**Blocks:** none.

## Slice 4: Visit notes per upcoming Event

Stack: no · Reads: docs/domain/booklet.md, docs/domain/components.md, docs/domain/appointments.md, docs/domain/todos.md · Tests: component · Blocked by: 2 · Check: apps/web/app/routes/app/groups/booklet/visitNotesPage.browser.test.tsx (new)

**User stories:** 8, 9, 10, 12.

**Build** (PRD: _The pages_, "Visit notes"; _Decisions_ rows on visit notes):

- `apps/web/app/routes/app/groups/booklet/pages/visitNotes.tsx` (new; id `visit-notes`, order 100, portrait, with `marks`): `load` reads, once at open (not live: the summary is worked out then), non-cancelled Events from now to 14 days ahead and, for each, `loadVisitWindow` and `loadVisitPrepData` (`lib/appointments/visitPrep.sync.ts`, the account's units) and its open linked todos (`entryTodosQuery`, `lib/todos`). The `Sheet` renders a `<section data-visit-notes="<entryId>">` per Event, `print:break-before-page` after the first: the Event line; "Since your last visit" from `visitPrepSection`, printed only when it has a filled subsection (it always returns a heading and, with any medication, Current medications: so "empty" means no subsection but those two); Questions (each open linked todo with `WriteInLines`, then blank question and answer pairs); Medication changes (`MedicationChangeRows`); Follow-ups (`WriteInLines`). No Events: one blank section.

**Acceptance criteria** (`apps/web/app/routes/app/groups/booklet/visitNotesPage.browser.test.tsx` (new)):

- [ ] Two seeded upcoming Events give two sections, soonest first, each with its title, day and time, place and provider; a cancelled one and one 20 days out give none.
- [ ] An Event with an open linked todo prints it under Questions with answer lines; a done linked todo isn't printed; blank question lines follow.
- [ ] An Event whose provider had a past visit shows the "Since your last visit" lines (a seeded medication change since then); an Event with nothing to summarise leaves the block out.
- [ ] Each section has the shared medication change rows; with no upcoming Events, one blank visit section prints.

**Blocks:** none.

## Slice 5: The cover page

Stack: no · Reads: docs/domain/booklet.md, docs/domain/components.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/booklet/coverPage.browser.test.tsx (new)

**User stories:** 1, 2, 12.

**Build** (PRD: _The page contract (unchanged but for one prop)_; _The pages_, "Cover"):

- `apps/web/app/lib/booklet/booklet.ts`: `BookletSheetProps<T>` gains optional `pages` (`{ id, title, purpose, marks }[]`, print order).
- `apps/web/app/routes/app/groups/booklet/route.tsx` `Booklet`: passes the ticked pages' descriptors as `pages` to every `Sheet`.
- `apps/web/app/routes/app/groups/booklet/pages/cover.tsx` (new; id `cover`, order 0, portrait, `marks: null`): a line per printed page other than itself (`data-cover-page="<id>"`: title, purpose, its marks or "Read only"), then the "Bringing sheets back" photo section (`data-cover-photos`).

**Acceptance criteria** (`apps/web/app/routes/app/groups/booklet/coverPage.browser.test.tsx` (new)):

- [ ] With the cover, the todo sheet and the medication list ticked, the cover lists exactly those two, in order: the todo sheet with its marks, the medication list as read only.
- [ ] Unticking the todo sheet removes its line; the cover never lists itself; the photo section is always there.
- [ ] The cover is first in the checklist and in print.

**Blocks:** none.
