# Plan: What you can tell Jot

> Source PRD: [`plans/quick-entry-4-prd.md`](quick-entry-4-prd.md). User-story numbers (US) refer to it. Backlog item B-896. Topic `quick-entry-4`.

## Status

**From the user:**

- 2026-11-29: "I want the what can I say, but we'll need to refine the examples a bit"
- 2026-11-29 (of the examples in B-896's notes): "those suggestions work for now. we'll revise them once we don the final testing of jot an it is feature complete. We can go ahead and build the cheat sheet and all fucntionality now and revise content later"
- 2026-11-29 (B-1184): "We'll also want the cheat sheet to be linked to from the new jot modal. Maybe in the "quick tips" section and add a ? icon button to that modal that pulls up the quick tips even after the "auto show" is done."

**Landing mode:** run everything through (started run-through; land each green wave, ask only real questions by `risa ask`). Models: slice 6 sonnet, the rest opus.

**Now:** waves 1 and 2 are landed: wave 1 (slice 1) as 7a57d0111 (PR #475), wave 2 (slice 2, the cheat sheet page) as 067aa83 (PR #476, components green on run 46339261979, layout-offline and first-sync browser checks passed). Codex is out of credits: both landed `--no-review` (review exits 4; do the same next time). Docs folded into assistant.md (10 KB, full: trim before adding). Wave 3 (slices 3, 4, 5, 6) is merged; `risa sync` needed no merge. The run was a flake outside our files (period.browser.test.tsx, run 46341332374), browser checks passed, docs folded, PR #478, Codex out of credits. The first land refused on a docs conflict with dev: synced with `--force` (78728e519); landing again with a components run on the synced tip. **Next:** that landing, the report, `risa rm` slices 3 to 6, rotate, then wave 4 (slice 7). `risa anchors` flags only files earlier slices create. The lean browser suite needs the user's word (never run it unasked): browser checks are `risa browser --changed` only.

**Open:** slice 1 added two example lines the user hasn't seen (`new med lisinopril 10 mg tablet`, `add provider Dr Kim cardiology 555-0100`) and all titles and `says` texts: name them in the landing report. The six tips-panel lines are in slice 7 (settled 2026-11-29). Also unseen by the user (slices 3, 5): the help example's text, `Go to the cheat sheet` and `Go to the words`, six card headings on the words page (`wordClusters.ts`); "show words" and the new page names after a go verb are now commands. Slice 7: never import `JotHelpHeader` outside jot/ (it pulls the guide's text into the shell); while the tips show, two "What can I say?" links are in the DOM, so scope tests to `[data-quick-tips-panel]`.

| Slice | Wave | State   | Merge into `prd/quick-entry-4` (slice commits) |
| ----- | ---- | ------- | ---------------------------------------------- |
| 1     | 1    | landed  | 065c9e004 (2c89f02b8, febc1bbed)               |
| 2     | 2    | landed  | f81124603 (849585d26)                          |
| 3     | 3    | merged  | 087530a0b (0757ffd7c)                          |
| 4     | 3    | merged  | 25471f04e (8cf310206)                          |
| 5     | 3    | merged  | e0ed2cf46 (16582750e)                          |
| 6     | 3    | merged  | 5ec3ec22a (31b19f7ce)                          |
| 7     | 4    | planned |                                                |

## Decisions every slice follows

- **The guide is the only list.** Pages read it; no page, link or test retypes a word or example (no fixed-copy tests, [components](../docs/domain/components.md#component-tests)).
- **No change to how any line reads** outside slice 5's help phrases. Existing parser tests pass unchanged.
- **Names:** user-visible text says Jot (`JOT`); code says `quickEntry*`. Say "event", never "appointment", in new wording. Fictional names only.
- **Kit only:** `Page`, `PageHeader`, `BackLink`, `TabNav`, `Card`, `Button`, `LINK`.
- **The bundle:** the pages' code loads only on their routes; slices 2 and 3 run `pnpm build:budget`.

## How to run this plan

- Wave 1: slice 1. Wave 2: slice 2. Wave 3: slices 3, 4, 5, 6 together, each owning its files. Wave 4: slice 7 (B-1184).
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

**The examples** (the user, 2026-11-29: they work for now and are revised later, so keep them all in this one module; "to-do", never "todo", in the lines; fixed fictional names). Correct a line only if it doesn't read as meant, and say so in the hand-off:

- Vitals: `bp 130/85 hr 72`, `temp 37.4 C`, `sugar 142 before breakfast`, `o2 96%`, `weight 154 lb`. Symptoms: `pain 4 left knee`, `headache yesterday 8pm`. Medications: `gave metformin`, `gave tylenol at 2pm`, `skipped metformin`, `refused metformin`, `gave evening meds`. Notes: `slept well`, `n: slept well, ate half of breakfast`. Events: `Dr Lee Friday 2pm`, `e: PT Tuesday 10am`. To-dos: `to-do call pharmacy tomorrow`, `to-do water plants every Monday`, `to-do pick up meds for Sam tomorrow`. Times: `bp 130/85 this morning`. Several at once: `gave metformin at 8am, bp 130/85, slept well`. Commands: `go to meds`, `go to last tuesday`, `planner in a new tab`.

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

---

## Slice 7: A ? button that opens the quick tips

Stack: no · Reads: docs/domain/assistant.md, docs/domain/components.md, docs/domain/ui-kit.md · Tests: component · Blocked by: 4 · Check: apps/web/app/components/quick-entry/quickEntryTipsButton.browser.test.tsx

**Item:** B-1184 (its notes are the spec).

### What to build

- An `IconButton` (a question mark from lucide, label "Quick tips", `aria-expanded`, 44px) in the Jot sheet, toggling the tips panel on request, however many focuses were used and after "Hide these tips for good". The "What can I say?" line from slice 4 stays.
- `useQuickEntryTips` and `QuickEntryTips.tsx`: a panel asked for also shows with a line typed, without hiding the cards. Asking never counts as one of `TIPS_FOCUSES`; closing it (by ? or its X) neither dismisses nor un-dismisses the automatic showing, and its X then reads "Close". Asked for, the panel's words are readable by screen readers. Focus stays in the field.
- Who sees no Jot (Viewers, B-1153) sees no button.
- `quickEntryExamples` (`quickEntryCopy.ts`) becomes the tips panel's six lines from B-896's notes (approved 2026-11-29, to-do spelled so): `bp 130/85 hr 72`, `gave metformin at 8am`, `pain 4 left knee`, `Dr Lee Friday 2pm`, `to-do call pharmacy tomorrow`, `gave metformin, bp 130/85, slept well`, still naming the group's own provider and medication; `quickEntryCopy.test.ts` follows. Each must read as the kind it shows; correct one only if it doesn't, and say so.

### Acceptance criteria

- [ ] Component test `quickEntryTipsButton.browser.test.tsx` (new): ? opens the panel after a dismissal and after the focuses are spent, and with a line typed the cards still show; closing it leaves the stored dismissal and count as they were; `aria-expanded` follows; the panel isn't hidden from screen readers when asked for; the field keeps focus; the automatic X still hides for good.
- [ ] `timelineQuickEntryTips.browser.test.tsx`, `quickEntrySheet.browser.test.tsx` and `quickEntryHelpLink.browser.test.tsx` pass unchanged; `risa check --quick "slice hand-off"` passes.

**Blocks:** none.
