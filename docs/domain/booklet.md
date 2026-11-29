# Booklet

PRD: [`care-booklet-prd`](../../plans/care-booklet-prd.md). ✅ Built: the printable care booklet, `…/booklet`, every page a member may see, picked by a checklist (`?pages=`), each on a new sheet of paper.

## The page contract

- `apps/web/app/lib/booklet/booklet.ts` (pure): `BookletPage<T>` (`id`, `order`, `title`, `purpose`, `marks`, `orientation`, `visible(role)`, `load(db, groupId, now)`, `Sheet`), `collectPages` (sorts by order; throws on a duplicate id or order), `bookletSelection`.
- `lib/booklet/urls.ts`: `bookletUrls.booklet(groupId, pages?)`, in `appUrls`. It never imports `booklet.ts` (`packages/api` typechecks what `appUrls` reaches).
- **Order numbers:** front 10, medication list 20, weekly 30, emergency 40, providers 50, contacts 60, todos 70; reserved for `care-booklet-3`: cover 0, routine 15, schedule 75, Timeline 80, as-needed log 90, visit notes 100, medication changes 110.

## The route

- `routes/app/groups/booklet/`: `pages.ts` globs `./pages/*.tsx` (tests excluded) into `collectPages` as `BOOKLET_PAGES`; `route.tsx` is a `clientLoader` only (the role, `now` fixed at open, the visible pages' `load`s in parallel into `initial[id]`) and shows only pages loaded at open, so a role change while open adds none. Ticking navigates with `replace`, building on ticks not yet in the URL (a ref), so quick ticks all count; `shouldRevalidate` skips same-path changes.
- In print: `<main data-print-page>`, the controls `print:hidden`, each ticked page in a `data-booklet-page="<id>"` wrapper, `print:break-before-page` on all but the first, `[page:weekly]` on a landscape page.
- `BookletPageHeader({ title, headingId, now })`: the page's h2, the recipient, the group, "Printed <date>" in the recipient's zone (UTC fallback). A page's `Sheet` brings its own `<article>` labelled by a `useId` heading.

## The pages

- **Who sees what:** every role gets the front page, medication list, weekly sheet, providers, contacts and todos; the emergency sheet only with `canReadRecipient(role, "details")`; the contacts sheet's outside contacts only with `"outsideContacts"`.
- **The existing sheets enter as they are** (medication list, weekly, emergency) through `index.ts` re-exports in `medications/print/`, `medications/print/week/` and `profile/print/` (an exception to "a route never imports another route's folder": `med-intervals` owns those folders). They keep their own h1 header and clock; the weekly sheet always shows this week. The profile header's Print opens the booklet for every member ("Print care booklet"); the emergency sheet keeps its own URL.
- **Providers** (`providersSheet`, in its page file): by `PROVIDER_TYPES`, then name; a past provider stays, marked " · Past". **Contacts** (`contactsSheet.ts`): Call first, Care team, Providers to call (an `/after.?hours/i` phone also under "After hours"), Pharmacies; current providers only; empty sections left out. **Todos** (`todoSheet`, `TODO_WRITE_IN_ROWS = 8`): the Todos tab's order (`todoTrees`, `todoOrder`), subtasks indented, absolute due dates, a member's real name; the marks line sits under the header.
- **Tests** sit beside the route, one file per page set, and never assert the whole checklist: other pages come and go, so a test checks its own pages' entries.
