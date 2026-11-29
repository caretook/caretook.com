# Booklet

PRD: [`care-booklet-prd`](../../plans/care-booklet-prd.md). 🟡 In progress: the printable care booklet, `…/booklet`, every page a member may see, picked by a checklist (`?pages=`), each on a new sheet of paper. Completed at landing.

## The page contract

- `apps/web/app/lib/booklet/booklet.ts` (pure): `BookletPage<T>` (`id`, `order`, `title`, `purpose`, `marks`, `orientation`, `visible(role)`, `load(db, groupId, now)`, `Sheet`), `collectPages` (sorts by order; throws on a duplicate id or order), `bookletSelection`.
- `lib/booklet/urls.ts`: `bookletUrls.booklet(groupId, pages?)`, in `appUrls`. It never imports `booklet.ts` (`packages/api` typechecks what `appUrls` reaches).
- **Order numbers:** front 10, medication list 20, weekly 30, emergency 40, providers 50, contacts 60, todos 70; reserved for `care-booklet-3`: cover 0, routine 15, schedule 75, Timeline 80, as-needed log 90, visit notes 100, medication changes 110.

## The route

- `routes/app/groups/booklet/`: `pages.ts` globs `./pages/*.tsx` (tests excluded) into `collectPages` as `BOOKLET_PAGES`; `route.tsx` is a `clientLoader` only (the role, `now` fixed at open, the visible pages' `load`s in parallel into `initial[id]`) and shows only pages loaded at open, so a role change while open adds none. Ticking navigates with `replace`; `shouldRevalidate` skips same-path changes.
- In print: `<main data-print-page>`, the controls `print:hidden`, each ticked page in a `data-booklet-page="<id>"` wrapper, `print:break-before-page` on all but the first, `[page:weekly]` on a landscape page.
- `BookletPageHeader({ title, headingId, now })`: the page's h2, the recipient, the group, "Printed <date>" in the recipient's zone (UTC fallback). A page's `Sheet` brings its own `<article>` labelled by a `useId` heading.
- **Who sees what:** the front page (`front`, "Profile") every role.
