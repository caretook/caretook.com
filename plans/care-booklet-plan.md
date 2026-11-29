# Plan: The printed care booklet

> Source PRD: [`plans/care-booklet-prd.md`](care-booklet-prd.md). User-story numbers (US) refer to it. Items B-918, B-1024, B-1031. Topic `care-booklet`, after `data-rights`.

## Status

**Landing mode:** run everything through (started run-through by the dispatcher, 2026-11-28).

**From the user:** (none yet)

**Now (2026-11-28):** wave 3: every slice merged (3 to 7) and B-918, B-1031, B-1024 done; the wave's CI run (components, run 46210851858) gave `file`: two `medicationPages.browser.test.tsx` tests assert the exact picks list (blamed on the branch). Slice 3's second fix merged (aab35271c, 5175862a7); components rerun out. Slice 4 also edited `profile/print/emergencySheetPage.browser.test.tsx` (its first test followed the old Print link). Slices 3 to 7 were started at once (worktrees `care-booklet-3`..`7`, one background agent each, all on opus; briefs in `.loops/.briefs/care-booklet-slice-<n>.md`). B-1031 (slice 6) and B-1024 (slice 7) claimed. B-1094 (fixes-bug, `PrintAllergies`/`PrintConditions` hard-coded ids) stays with fixes-bug; slices told not to fix it. Wave 2 landed through PR #373. Slice 2's notes for pages: a page's `Sheet` brings its own `<article>` and passes a `useId` heading id to `BookletPageHeader({ title, headingId, now })`; page headers are h2. Slices 3 and 5 report that slice 2's `booklet.browser.test.tsx` asserts only the front page (picks `["front+"]`, one print page); slice 3's fix (merged) makes it hold for any set of pages. Slice 5 keeps past providers, marked " · Past"; slice 6 leaves past providers off its call lists (both assumed). Slice 6 copies the emergency sheet's phone markup (a shared print phone block could follow later). Slice 7 (assumed): todos follow the Todos tab's order (`todoTrees`, `todoOrder`) rather than the PRD's "then title"; due dates print absolute; the marks line is a paragraph under the header (`BookletPageHeader` has no marks prop). Lesson: after a forced sync commit nothing before landing, so Codex's clean verdict carries over the plain dev merge.

| Slice | Wave | State                             | Merge into `prd/care-booklet` (slice commits)    |
| ----- | ---- | --------------------------------- | ------------------------------------------------ |
| 1     | 1    | landed (merge 3eb062cbc, PR #370) |                                                  |
| 2     | 2    | landed (merge d0eb2fd6e, PR #373) |                                                  |
| 3     | 3    | merged, fix merged                | fda9c65be (3705ccb46); fix eb1dcc57a (8f150a09c) |
| 4     | 3    | merged                            | 39ff750c3 (79a065159)                            |
| 5     | 3    | merged                            | 1ca6a5c75 (1136df120)                            |
| 6     | 3    | merged                            | 9e3dea107 (f3d9f13c4)                            |
| 7     | 3    | merged                            | 6dd4c101e (daab724e1)                            |

**Backlog:** claim B-918 when slice 1 starts, B-1031 with slice 6, B-1024 with slice 7. `risa backlog done` B-918 after slices 1 to 5, B-1031 after 6, B-1024 after 7.

## Architectural decisions

Durable decisions every slice follows:

- **One page contract:** every booklet page is one file in `apps/web/app/routes/app/groups/booklet/pages/` exporting `page: BookletPage<T>` (PRD _The booklet area_). The booklet finds pages by glob; no slice after the second edits the route, the contract or another page's file.
- **Order numbers are fixed** in the PRD (_The booklet area_, "Order numbers"); a page takes its own.
- **Local data only:** pages read the device's local copy through existing `lib/` queries and loaders (import, never edit: those folders belong to other topics), and keep live with `useLiveQuery` seeded from `load`. No server call, no schema change, no migration, no new dependency.
- **Who sees a page** is its `visible(role)`, matching what the device holds (PRD _Decisions_).
- **Tests sit beside the route**, never inside `pages/` (the glob skips `*.test.tsx`, but keep them out anyway). One test file per slice, named in its `Check:`.
- **Loops don't edit docs.** At landing the orchestrator writes `docs/domain/booklet.md` (the page contract, order numbers, who sees what), adds `booklet` to AGENTS.md's _Area index_, notes the booklet in [profiles](../docs/domain/profiles.md) and [medications](../docs/domain/medications.md), and files the `fixes-nit` item to move the three existing sheets into a feature folder after `med-intervals` lands (PRD _Notes_).

## How to run this plan

- **Wave 1:** slice 1 alone (the pure contract and the URL).
- **Wave 2:** slice 2 alone (the route and the front page; every page slice builds on it).
- **Wave 3:** slices 3 to 7 at once. Each adds its own page files and its own test file; none edits slices 1 and 2's files, and no two share a file (slice 4 alone touches the profile folder).
- **Seven slices**, one over the usual six: the send-back split the frame in two, and the page slices stay together so the booklet lands usable.
- **Gates:** each slice's `Check:` and `risa check`; the wave gate runs the component tests of `routes/app/groups/booklet/`, `profile/` and `medications/print/`.

## Slice 1: The page contract and the booklet's URL

Stack: no · Reads: docs/domain/components.md, docs/domain/app-shell.md · Tests: unit · Blocked by: none · Check: apps/web/app/lib/booklet/booklet.test.ts (new)

**User stories:** 3, 6 (the rules under the frame).

**Build** (PRD: _The booklet area_, "The page contract", "Discovery", "Selection"):

- `apps/web/app/lib/booklet/booklet.ts` (new, pure): the `BookletPage<T>` and `BookletPageId` types, `collectPages(modules)` (each module's `page`, sorted by order; throws on a duplicate id or order), `bookletSelection(pages, role, pagesParam)`, `pagesParam(selectedIds)`.
- `apps/web/app/lib/booklet/urls.ts` (new): `bookletUrls.booklet(groupId, pages?)` (`?pages=` comma-joined ids; omitted for all), composed into `apps/web/app/lib/app-shell/appUrls.ts` (append, as the other areas).

**Acceptance criteria** (`apps/web/app/lib/booklet/booklet.test.ts` (new), web:unit):

- [ ] `collectPages` sorts by order and throws on two pages with the same id or the same order.
- [ ] `bookletSelection`: no `?pages=` selects every visible page; `pages=front` selects only it; an unknown id is ignored; an empty `pages=` selects none; a page whose `visible` is false for the role is left out entirely.
- [ ] `appUrls.booklet(groupId)` and `appUrls.booklet(groupId, ["front", "medications"])` give `…/booklet` and `…/booklet?pages=front,medications`, and `pagesParam` round-trips through `bookletSelection`.

**Blocks:** 2.

## Slice 2: The booklet page and the front page

Stack: no · Reads: docs/domain/components.md, docs/domain/ui-kit.md, docs/domain/profiles.md · Tests: component · Blocked by: 1 · Check: apps/web/app/routes/app/groups/booklet/booklet.browser.test.tsx (new)

**User stories:** 1, 2, 3, 4, 11.

**Build** (PRD: _The booklet area_, "The route", "A shared page header"; _The pages_, "Front page"):

- `apps/web/app/routes/app/groups/booklet/routes.ts` (new) with `route("booklet", …)`, appended to the group's children in `apps/web/app/routes.ts`; `scripts/project/check-areas.d/booklet` (new: the folder's component tests, `-`).
- `apps/web/app/routes/app/groups/booklet/route.tsx` (new): the glob into `collectPages`, `clientLoader` (visible pages' `load`s), the checklist (`CheckField` per page), Print, the ticked pages in `data-booklet-page` wrappers with page breaks, `BookletPageHeader` (in this file or beside it), `shouldRevalidate`. Its `<main>` carries `data-print-page`, as the existing print routes do, so `app.css`'s print block (and its `@page weekly`) applies.
- `apps/web/app/routes/app/groups/booklet/pages/front.tsx` (new): the front page (order 10, every role).

**Acceptance criteria** (`apps/web/app/routes/app/groups/booklet/booklet.browser.test.tsx` (new)):

- [ ] An owner opening `…/booklet` sees the checklist with the front page ticked and the front page showing the recipient's name, preferred name, birthday and age, code status, allergies (most severe first) and active conditions, and the header's printed date in the recipient's zone.
- [ ] Unticking the front page sets `?pages=` (empty) and disables Print; `?pages=front` opened directly ticks only it.
- [ ] Under `commands.media("print")` the checklist and frame are hidden and each page wrapper but the first breaks before.
- [ ] A viewer sees the front page.
- [ ] Offline (the local database only, no `api` calls) the page renders.

**Blocks:** 3, 4, 5, 6, 7.

## Slice 3: The medication list and weekly sheet in the booklet

Stack: no · Reads: docs/domain/components.md, docs/domain/medications.md · Tests: component · Blocked by: 2 · Check: apps/web/app/routes/app/groups/booklet/medicationPages.browser.test.tsx (new)

**User stories:** 1, 5.

**Build** (PRD: _The pages_, "Medication list … emergency sheet"; _Notes_, "The import exception"):

- `apps/web/app/routes/app/groups/medications/print/index.ts` (new): re-exports the list's sheet component, loader and live hook. `apps/web/app/routes/app/groups/medications/print/week/index.ts` (new): the weekly chart, its loader, its live hook and the week-start helper the weekly route uses. No other edit in those folders (`med-intervals` owns them).
- `apps/web/app/routes/app/groups/booklet/pages/medications.tsx` (new): order 20, every role, with `PrintAllergies` and `PrintConditions` as on the list route.
- `apps/web/app/routes/app/groups/booklet/pages/weekly.tsx` (new): order 30, every role, landscape, this week. It wraps `useWeeklySheet` as it is: the hook fixes its own `now` and reads `useGroup()`, so the booklet's `now` doesn't reach it (a harmless difference of moments).

**Acceptance criteria** (`apps/web/app/routes/app/groups/booklet/medicationPages.browser.test.tsx` (new)):

- [ ] A member's booklet lists the front page, medication list and weekly sheet in that order; the list shows a current medication's row and the allergies block as its standalone route does; the weekly sheet shows this week's Monday and a pass's G/S/R boxes.
- [ ] A viewer gets both pages.
- [ ] The weekly page's wrapper carries the weekly named page (`[page:weekly]`), so it prints landscape.
- [ ] The standalone medication print tests pass unchanged (the wave gate runs them).

**Blocks:** none.

## Slice 4: The emergency sheet in the booklet, and Print from the profile opens it

Stack: no · Reads: docs/domain/profiles.md, docs/domain/components.md · Tests: component · Blocked by: 2 · Check: apps/web/app/routes/app/groups/profile/profile.browser.test.tsx

**User stories:** 7, 6, 5.

**Build** (PRD: _Decisions_, "The profile header's Print"; _The pages_, "Medication list … emergency sheet"):

- `apps/web/app/routes/app/groups/profile/print/index.ts` (new): re-exports `EmergencySheet`, `loadEmergencySheetRows`, `useEmergencySheet`. No other edit in that folder.
- `apps/web/app/routes/app/groups/booklet/pages/emergency.tsx` (new): order 40, `visible` = `canReadRecipient(role, "details")`.
- `apps/web/app/routes/app/groups/profile/ProfileHeader.tsx`: `PrintLink` goes to `appUrls.booklet(groupId)` with `aria-label="Print care booklet"`, shown to every member (not only detail readers); Edit's rules unchanged.
- `apps/web/app/routes/app/groups/profile/profile.browser.test.tsx`: the Print expectations follow (`PRINT_URL` becomes the booklet's; the viewer now has Print), and the booklet route joins the world through `profileWorld`'s extra `routes`, so a test follows Print into the booklet.

**Acceptance criteria** (`profile.browser.test.tsx`):

- [ ] Owner, caretaker and viewer each see Print on the profile, linking to `…/booklet`, offline too.
- [ ] Following Print, a caretaker's booklet lists and shows the emergency sheet (an emergency contact's name); a viewer's lists neither it nor its content.
- [ ] Edit still shows only for writers and stays disabled offline; the emergency sheet's own page tests pass unchanged (the wave gate runs them).

**Blocks:** none.

## Slice 5: The providers list

Stack: no · Reads: docs/domain/components.md, docs/domain/providers.md · Tests: component · Blocked by: 2 · Check: apps/web/app/routes/app/groups/booklet/providersPage.browser.test.tsx (new)

**User stories:** 8, 1.

**Build** (PRD: _The pages_, "Providers list"):

- `apps/web/app/routes/app/groups/booklet/pages/providers.tsx` (new, order 50, every role): the pure `providersSheet(providers)` builder (in the page file, or a sibling file beside the route if long) and the sheet with `BookletPageHeader`, over `providersQuery` (live only, lib/providers).

**Acceptance criteria** (`apps/web/app/routes/app/groups/booklet/providersPage.browser.test.tsx` (new)):

- [ ] Providers are grouped clinicians, practices, pharmacies, other (`PROVIDER_TYPES`), by name within a group; each shows specialty, every labelled phone and the address.
- [ ] A deleted provider is left out; with none, "No providers yet."
- [ ] A viewer gets the page.

**Blocks:** none.

## Slice 6: The care team contacts sheet

Stack: no · Reads: docs/domain/components.md, docs/domain/profiles.md, docs/domain/providers.md, docs/domain/care-groups.md · Tests: component · Blocked by: 2 · Check: apps/web/app/routes/app/groups/booklet/contactsPage.browser.test.tsx (new)

**User stories:** 9, 6.

**Build** (PRD: _The pages_, "Care team contacts"):

- `apps/web/app/routes/app/groups/booklet/pages/contacts.tsx` (new, order 60, every role) and its pure `contactsSheet(...)` builder (in the page file, or a sibling beside the route if long): Call first from `emergencyEntries` (lib/profiles emergencyList) over the members (lib/care-groups members sync) and, for members who pass `canReadRecipient(role, "outsideContacts")`, outside contacts (lib/profiles recipient details sync); Care team from the member-share rows; Providers to call with the after-hours callout; Pharmacies.

**Acceptance criteria** (`apps/web/app/routes/app/groups/booklet/contactsPage.browser.test.tsx` (new)):

- [ ] An owner's sheet lists Call first in emergency order with the primary marked, an outside contact included; the care team with relationships and shared phones; a clinician's phone labelled "After hours" under the after-hours heading; a pharmacy's phone under Pharmacies.
- [ ] A viewer's sheet has no outside contacts and no recipient details, and still lists members and providers.
- [ ] Empty sections are left out.

**Blocks:** none.

## Slice 7: The todo sheet

Stack: no · Reads: docs/domain/components.md, docs/domain/todos.md · Tests: component · Blocked by: 2 · Check: apps/web/app/routes/app/groups/booklet/todosPage.browser.test.tsx (new)

**User stories:** 10, 1.

**Build** (PRD: _The pages_, "Todos"):

- `apps/web/app/routes/app/groups/booklet/pages/todos.tsx` (new, order 70, every role, `marks` as the PRD says) and its pure `todoSheet(todos, now, timeZone)` builder (in the page file, or a sibling beside the route if long), over `todosQuery` (lib/todos; open, not deleted) and the members for assignee names; `TODO_WRITE_IN_ROWS = 8`. Top-level todos only, a subtask indented under its parent; a repeating todo prints its current open instance (record both as assumed in the hand-off).

**Acceptance criteria** (`apps/web/app/routes/app/groups/booklet/todosPage.browser.test.tsx` (new)):

- [ ] Open todos only (a done and a deleted one left out), overdue and today first, then by due date, no due date last; each row has a tick box, title, due, assignee and initials box.
- [ ] Eight blank write-in rows follow, and the header shows the page's marks line.
- [ ] A viewer gets the page; with no open todos it shows the write-in rows alone.

**Blocks:** none.
