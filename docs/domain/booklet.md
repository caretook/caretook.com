# Booklet

PRDs: [`care-booklet-prd`](../../plans/care-booklet-prd.md), [`care-booklet-3-prd`](../../plans/care-booklet-3-prd.md). ✅ Built: the printable care booklet, `…/booklet`, every page a member may see, picked by a checklist (`?pages=`), each on a new sheet of paper.

## The page contract

- `apps/web/app/lib/booklet/booklet.ts` (pure): `BookletPage<T>` (`id`, `order`, `title`, `purpose`, `marks`, `orientation`, `visible(role)`, `load(db, groupId, now)`, `Sheet`), `collectPages` (sorts by order; throws on a duplicate id or order), `bookletSelection`. `BookletSheetProps<T>.pages` (optional): the ticked pages' `BookletPageSummary` (`id`, `title`, `purpose`, `marks`) in print order, the page itself included; the route passes it to every `Sheet`, only the cover reads it.
- Pages hold no SQL (`libLayout.test.ts`): they read through existing `lib/` queries and loaders.
- `lib/booklet/urls.ts`: `bookletUrls.booklet(groupId, pages?)`, in `appUrls`. It never imports `booklet.ts` (`packages/api` typechecks what `appUrls` reaches).
- **Order numbers:** cover 0, front 10, medication list 20, weekly 30, emergency 40, providers 50, contacts 60, todos 70, schedule 75, Timeline 80, visit notes 100, medication changes 110; reserved for `care-booklet-4`: routine 15, as-needed log 90.

## The route

- `routes/app/groups/booklet/`: `pages.ts` globs `./pages/*.tsx` (tests excluded) into `collectPages` as `BOOKLET_PAGES`; `route.tsx` is a `clientLoader` only (the role, `now` fixed at open, the visible pages' `load`s in parallel into `initial[id]`) and shows only pages loaded at open, so a role change while open adds none. Ticking navigates with `replace`, building on ticks not yet in the URL (a ref), so quick ticks all count; `shouldRevalidate` skips same-path changes.
- In print: `<main data-print-page>`, the controls `print:hidden`, each ticked page in a `data-booklet-page="<id>"` wrapper, `print:break-before-page` on all but the first, `[page:weekly]` on a landscape page.
- `BookletPageHeader({ title, headingId, now })`: the page's h2, the recipient, the group, "Printed <date>" in the recipient's zone (UTC fallback). A page's `Sheet` brings its own `<article>` labelled by a `useId` heading.

## The pages

- **Who sees what:** every role gets the front page, medication list, weekly sheet, providers, contacts and todos; the emergency sheet only with `canReadRecipient(role, "details")`; the contacts sheet's outside contacts only with `"outsideContacts"`.
- **The existing sheets enter as they are** (medication list, weekly, emergency) from `components/print/` (`medications/`, `weekly/`, `emergency/`, each through its own `index.ts`), shared with their own print routes. They keep their own h1 header and clock; the weekly sheet always shows this week. The profile header's Print opens the booklet for every member ("Print care booklet"); the emergency sheet keeps its own URL.
- **Providers** (`providersSheet`, in its page file): by `PROVIDER_TYPES`, then name; a past provider stays, marked " · Past". **Contacts** (`contactsSheet.ts`): Call first, Care team, Providers to call (an `/after.?hours/i` phone also under "After hours"), Pharmacies; current providers only; empty sections left out; Call first and Care team are the page's two columns (from `sm` and in print), each one column, a lone one full width. **Todos** (`todoSheet`, `TODO_WRITE_IN_ROWS = 8`): the Todos tab's order (`todoTrees`, `todoOrder`), a subtask's box under its parent's text (one 2.5rem step a level, uncapped, box and title in one cell), absolute due dates, a member's real name; the marks line sits under the header.
- **Cover** (`cover`, `marks: null`): a `data-cover-page="<id>"` line per other printed page (title, purpose, its marks or "Read only"), the list left out when the cover prints alone; then "Bringing sheets back" (`data-cover-photos`), always. It prints first, so every other page breaks before it.
- **Schedule** (`scheduleSheet`, read only): live Med times in order with their medications and amounts, own clock times, then "Every few hours" and "As needed" in `scheduleText`'s words; non-cancelled Events from now to 14 days by day in the recipient's zone, through `upcomingQueries` (`upcomingOrderIn`, `timeRange`), or "No Events in the next 14 days."
- **Timeline** (landscape, write-in): a key (active symptom names A to Z, live; the 0–10 scale; temperature in the account's unit, read at open), 10 `data-timeline-row` rows of eight `data-timeline-cell` columns, then the Shift handoff box (`data-timeline-handoff`).
- **Visit notes** (write-in, read once at open): a `data-visit-notes="<entryId>"` section per non-cancelled Event in the next 14 days, soonest first, each on its own sheet: the Event; "Since your last visit" (`visitPrepSection` through the shared `components/visitPrep/VisitPrepLines.tsx`, the visit prep sheet's own display) only with a filled subsection besides Current medications; Questions (open linked todos with answer lines, then blank pairs); change rows; Follow-ups. No Events: one blank section.
- **Medication changes** (write-in): the marks line (a member confirms each change in Caretook) and 10 change rows.
- **Shared write-in parts** (`routes/app/groups/booklet/WriteIn.tsx`, every write-in page uses them, none builds its own): `MarksLine` (`data-booklet-marks`), `TickBox`, `WriteInLines` (`data-booklet-write-lines`), `MedicationChangeRows` (`data-med-change-row`: Date, New / Changed / Stopped boxes, Medicine and strength, Dose and when, Who ordered it, Initials). The todo sheet uses `MarksLine` and `TickBox`; its blank rows keep `data-booklet-write-in`.
- **Who sees the new pages:** every role that opens the booklet; the easy roles get Not found on the whole route, so "every role" tests cover owner, admin, caretaker and viewer.
- **Tests** sit beside the route, one file per page set, and never assert the whole checklist: other pages come and go, so a test checks its own pages' entries.
