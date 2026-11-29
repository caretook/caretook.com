# Plan: What you can tell Jot

> Source PRD: [`plans/quick-entry-4-prd.md`](quick-entry-4-prd.md). User-story numbers (US) refer to it. Backlog item B-896. Topic `quick-entry-4`.

## Status

**From the user:** none yet.

| Slice | Wave | State   | Merge into `prd/quick-entry-4` (slice commits) |
| ----- | ---- | ------- | ---------------------------------------------- |
| 1     | 1    | planned |                                                |
| 2     | 2    | planned |                                                |
| 3     | 3    | planned |                                                |
| 4     | 3    | planned |                                                |
| 5     | 3    | planned |                                                |
| 6     | 3    | planned |                                                |

## Decisions every slice follows

- **The guide is the only list.** Pages read it; no page, link or test retypes a word or example (no fixed-copy tests, [components](../docs/domain/components.md#component-tests)).
- **No change to how any line reads** outside slice 5's help phrases. Existing parser tests pass unchanged.
- **Names:** user-visible text says Jot (`JOT`); code says `quickEntry*`. Say "event", never "appointment", in new wording. Fictional names only.
- **Kit only:** `Page`, `PageHeader`, `BackLink`, `TabNav`, `Card`, `Button`, `LINK`.
- **The bundle:** the pages' code loads only on their routes; slices 2 and 3 run `pnpm build:budget`.

## How to run this plan

- Wave 1: slice 1. Wave 2: slice 2. Wave 3: slices 3, 4, 5, 6 together, each owning its files.
- The row waits for `code-health-10`, whose hot files include the setup pages slice 6 edits.
- At landing: `assistant.md` gets the guide, the pages, the link and the help phrases (trim to its budget); `app-shell.md` the allow-list paths and setup's link.

---

## Slice 1: The guide, from the parser's tables

Stack: no · Reads: docs/domain/assistant.md · Tests: unit · Blocked by: none · Check: packages/data/src/db/schema/assistant/quickEntryGuide.test.ts

**User stories:** 1, 2, 3, 8.

### What to build

- `packages/data/src/db/schema/assistant/quickEntryGuide.ts` (new): `QUICK_ENTRY_CHEAT_SHEET` and `QUICK_ENTRY_WORDS` as the PRD's _Implementation decisions_ describe (the first two bullets and the symptom one). Records over `QuickEntryKind`, `VocabularyRole` and the symptom stems make a missing one a type error. Its `QUICK_ENTRY_GUIDE_CONTEXT` (the fictional medication, provider, med time and member the examples name) is exported for the test and nothing else.
- `packages/data/src/db/schema/assistant/quickEntry.ts`: export `DOSE_VERBS`, `PREFIXES` and `SYMPTOM_STEMS` (the last `as const`). The index must not widen: the guide imports them by path, and `packages/data/src/db/schema/assistant/index.ts` re-exports only the guide's names (if `export *` would leak the three, name the parser's public exports instead).
- `packages/data/src/db/schema/schemaExports.test.ts`: the guide's names added to the frozen list, nothing else.

### Acceptance criteria

- [ ] Unit tests in `quickEntryGuide.test.ts` (new), with `QUICK_ENTRY_GUIDE_CONTEXT` and a fixed `now`: every example's parts lead with the kinds its `reads` says, through `parseQuickEntry` (or `readCommand` for a command), none blocked; every kind has an example, one example's action is `givePass`, and one vital example gives a unit; no line appears twice.
- [ ] Words: each group's words equal its table's rows, read from the tables (vitals, units, dose words, vocabulary by role, pages, new-tab phrases, prefixes); each stem's word starts with its stem (or is it) and reads as a symptom on its own.
- [ ] `risa check --quick "slice hand-off"` passes, with the parser's own tests unchanged.

**Blocks:** 2, 3, 5.

---

## Slice 2: The cheat sheet page

Stack: no · Reads: docs/domain/app-shell.md, docs/domain/components.md, docs/domain/ui-kit.md · Tests: component · Blocked by: 1 · Check: apps/web/app/routes/app/groups/jot/cheatSheet.browser.test.tsx

**User stories:** 1, 2.

### What to build

- `apps/web/app/routes/app/groups/jot/routes.ts` (new): `jotRoutes`, `jot` and `jot/words`, spread into the group's list in `apps/web/app/routes.ts`. Slice 3 fills the second: until then register only `jot`.
- `apps/web/app/routes/app/groups/jot/route.tsx` (new): the page; a `BackLink` to the timeline, a `PageHeader`, and a `Card` per section of `QUICK_ENTRY_CHEAT_SHEET`, each example its line (monospace) and what it does. No loader, no device read.
- `apps/web/app/lib/assistant/urls.ts` (new): `jotHelp(groupId)` and `jotWords(groupId)`, composed into `appUrls` (`apps/web/app/lib/app-shell/appUrls.ts`).

### Acceptance criteria

- [ ] Component test `cheatSheet.browser.test.tsx` (new): the page shows every section and every example of `QUICK_ENTRY_CHEAT_SHEET`, offline; a Viewer sees the same; Back goes to the timeline; no horizontal overflow at 320px.
- [ ] `pnpm build:budget` and `risa check --quick "slice hand-off"` pass.

**Blocks:** 3, 4, 5, 6.

---

## Slice 3: The words page

Stack: no · Reads: docs/domain/components.md, docs/domain/ui-kit.md · Tests: component · Blocked by: 1, 2 · Check: apps/web/app/routes/app/groups/jot/words.browser.test.tsx

**User stories:** 3.

### What to build

- `apps/web/app/routes/app/groups/jot/words/route.tsx` (new), registered in `apps/web/app/routes/app/groups/jot/routes.ts`: a `Card` per group of `QUICK_ENTRY_WORDS`, its words a wrapping list.
- `apps/web/app/routes/app/groups/jot/JotHelpHeader.tsx` (new): the back link, `PageHeader` and `TabNav` (Cheat sheet, Words) both pages use; `apps/web/app/routes/app/groups/jot/route.tsx` swaps its header for it.

### Acceptance criteria

- [ ] Component test `words.browser.test.tsx` (new): the page shows every group and word of `QUICK_ENTRY_WORDS`; the tabs go between the two pages and mark the current one; no horizontal overflow at 320px.
- [ ] `pnpm build:budget` and `risa check --quick "slice hand-off"` pass; `cheatSheet.browser.test.tsx` passes unchanged.

**Blocks:** none.

---

## Slice 4: A link from the box

Stack: no · Reads: docs/domain/assistant.md, docs/domain/app-shell.md, docs/domain/components.md · Tests: component, unit · Blocked by: 2 · Check: apps/web/app/components/quick-entry/quickEntryHelpLink.browser.test.tsx

**User stories:** 4, 5.

### What to build

- `apps/web/app/components/quick-entry/QuickEntryHelpLink.tsx` (new): "What can I say?", a `LINK` to `appUrls.jotHelp` that also calls `closeQuickEntry()` (on the cheat sheet itself the path doesn't change, so the sheet wouldn't close by itself). In the tips panel it comes after the X (a test Tabs from the field straight to the X).
- `apps/web/app/components/quick-entry/QuickEntryBox.tsx`: the link under the field while the box is empty (both sizes); gone once there is text.
- `apps/web/app/components/quick-entry/QuickEntryTips.tsx`: the same link at the end of the panel, outside the part hidden from screen readers; the panel's "a press never takes focus" rule must not stop its click.
- `apps/web/app/lib/assistant/easyModeLock.ts` `easyRoleAllows`: exactly `jotHelp` and `jotWords`; rows in its existing unit test.

### Acceptance criteria

- [ ] Component test `quickEntryHelpLink.browser.test.tsx` (new): an empty box shows the link and a typed line hides it; in the sheet it opens the cheat sheet and closes the sheet, also when the sheet was opened on the cheat sheet; the tips panel shows it too, and a tap there opens the page; an Easy helper's box shows it and the page stays (no redirect to the timeline).
- [ ] Rows in `easyModeLock.test.ts`: both paths allowed, `jotx` and `jot/other` refused.
- [ ] `timelineQuickEntryTips.browser.test.tsx` and `quickEntrySheet.browser.test.tsx` pass unchanged; `risa check --quick "slice hand-off"` passes.

**Blocks:** none.

---

## Slice 5: "help" and "what can I say"

Stack: no · Reads: docs/domain/assistant.md, docs/domain/components.md · Tests: unit, component · Blocked by: 1, 2 · Check: apps/web/app/components/quick-entry/quickEntryCommand.browser.test.tsx

**User stories:** 6.

### What to build

- `packages/data/src/domain/assistant/quickEntryGoTo.ts`: `QuickEntryPage` gains `cheatSheet` and `words`; `QUICK_ENTRY_PAGES` rows "cheat sheet", "cheatsheet", "words", "vocabulary". `HELP_PHRASES` (new; the domain index re-exports the module, so add the name to the frozen list in `packages/data/src/domain/domain.test.ts`): "help", "what can i say", "what can you do"; `readCommand` reads a whole line equal to one (with or without new-tab wording) as the `cheatSheet` page. Anything more on the line ("help mom shower", "n: help") keeps its reading. The guide's page group needs no edit: it reads the table.
- `apps/web/app/lib/assistant/runCommand.ts` `PAGE_URLS` and `apps/web/app/components/quick-entry/quickEntryCopy.ts` `QUICK_ENTRY_PAGE_NAMES`: the two pages (the records fail typecheck until they have them).
- `packages/data/src/db/schema/assistant/quickEntryGuide.ts`: the help phrases as an example in the commands section.

### Acceptance criteria

- [ ] Component steps in `quickEntryCommand.browser.test.tsx`: "what can I say" shows the command card and Go opens the cheat sheet and closes the sheet; "help in a new tab" calls a stubbed `window.open` with its URL.
- [ ] Unit rows in `quickEntryGoTo.test.ts`: each help phrase and each new page name; "help mom shower", "n: help", "what can i say to her doctor" are not commands.
- [ ] `quickEntryGuide.test.ts` passes with the new example; `risa check --quick "slice hand-off"` passes.

**Blocks:** none.

---

## Slice 6: A link from setup

Stack: no · Reads: docs/domain/app-shell.md, docs/domain/components.md · Tests: component · Model: sonnet · Blocked by: 2 · Check: apps/web/app/routes/app/groups/setup/setup.browser.test.tsx

**User stories:** 7.

### What to build

- `apps/web/app/routes/app/groups/setup/layout/route.tsx` `SetupLayout`: on the last page (no `next`), a line above the Later and Next row: a `LINK` to `appUrls.jotHelp(groupId)` reading "See what you can tell Jot" (`JOT` for the name), with `data-setup-jot`. Nothing else on the page changes; leaving by it counts as Later, as any exit does.

### Acceptance criteria

- [ ] In `setup.browser.test.tsx`: the last page has the link to `appUrls.jotHelp`; the pages before it don't.
- [ ] `risa check --quick "slice hand-off"` passes.

**Blocks:** none.
