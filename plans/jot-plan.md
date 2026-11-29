# Plan: Jot (jot)

> Source PRD: [`plans/jot-prd.md`](jot-prd.md). User-story numbers (US) refer to it. Backlog item B-1083.

## Status

**From the user:** none yet.

**Landing mode:** run everything through (started run-through by the dispatcher, 2026-11-29). Ask only real questions, through `risa ask` and a skeptic.

**Wave 1 landed** 2026-11-29 as `b13571134` (PR #411); **wave 2 landed** 2026-11-29 as `79a702ce5` (PR #412, CI components green run 46254944990, browser sign-in, session-end, ui passed). Both `--no-review`: Codex out of credits. Reports filed (a521, and wave 2's). Worktrees jot-1..4 removed. Docs folded: assistant (the name Jot), app-shell (tab bar halves and circle), ui-kit (`Sheet` `placement="center"`).

**Wave 3 (session 3, 2026-11-29):** slice 5 handed off (check passed) and merged as `dc7c78dd3`; B-1083 marked done. CI components run 46256713784 `file`: blame puts 3 failures on slice 5 (timelineQuickEntrySuggestions x2, timelineQuickEntryNewItems x1); fixed by slice 5 (seam keeps room above the box, `9d7b4b942`) and merged again. Rerun green (components run 46257828679 on 7bb87b0a); `risa sync` up to date; jot-5 removed. Browser: `roundtrip` passed (the only changed-file check); suite not run (skeptic s134 decided, filed a523). PR #414; Codex out of credits. Docs folded (timeline, assistant). Land refused (dev brought test setup); `risa sync --force` merged dev as `af7867ebb`; components recheck on the synced tip running. Next: land `--no-review`, then the its CI tier, `caffeinate -i risa browser --suite` once (screens changed), PR, review, land, mark B-1083 done, then `risa rm jot` as the last step.

**Models:** 1 and 2 ran on sonnet (the plan's `Model: sonnet`); 3, 4 on opus; 5 on opus.

**Docs at landing:** timeline.md line 36 still describes the full view's box; assistant.md: the full view's box is now the Jot window.

**Open:** B-1124 (dark tab bar glass at 40% no longer stands apart from cards; slice 3 dropped `frame`'s dark card-contrast assertion) is filed under `fixes-ui` for the user's review.

| Slice | Wave | State       | Merge into `prd/jot` (slice commits) |
| ----- | ---- | ----------- | ------------------------------------ |
| 1     | 1    | landed      | 6ec02e1b8 (26f4a5e14..e1723f63d)     |
| 2     | 1    | landed      | baa66a97d (b12874aaf)                |
| 3     | 2    | landed      | deb957012 (0d0d15fa3)                |
| 4     | 2    | landed      | 399bb7466 (e9d71c21a)                |
| 5     | 3    | in progress |                                      |

**Backlog:** B-1083 claimed by prd/jot; done after slice 5 merges. Its marketing half is B-1121 (Name Jot in the marketing copy, `fixes-ui`), which runs after this topic lands.

## Architectural decisions

- **App UI only:** `apps/web/app/` plus one message string in `packages/data/src/db/schema/assistant/quickEntry.ts`. No schema, migration, API, sync or dependency change.
- **One window, many openers:** the circle, the header button, the keys and "Add an entry" all call `openQuickEntry`; the group layout's `QuickEntrySheet` is the only full-timeline box.
- **Colours from theme tokens only** (`primary`, `base-*`, `neutral`, `color-mix` of them); never the mockup's hexes.
- **Motion on `--motion`**, none under reduced motion.
- **Code names stay `quickEntry*`;** only user-visible text says Jot.
- **Fictional data only** in tests.

## Flags for the skeptic

- First skeptic (send-back, s131): fixed all five: `useKeyboardInset` is moved, not assumed (slice 4); the seam keeps the `canWrite` and easy guards (slice 5); `timelineRemembered` is named (slice 5); the marketing half is B-1121; the circle escapes the bar's clip (slice 3). Second skeptic (go): slice 1 also names the parser's unit test; the seam's box sits above the whole timeline rather than under the live banner, which only `timelineRemembered` notices (named).

- Slice 1 names 8 files (`check-plan`: budget about 4): five one-string edits and three tests' selector swaps, all spelled out (`Model: sonnet`). Split, the header button's name and the tests that select it would land in different slices, sharing those test files.
- Slice 2 changes about 12 test files, each by one line (an import or a routes constant): mechanical, `Model: sonnet`, one narrow check. Splitting it gives slices that can't each land green (a half-moved set is fine, but two slices would share `timelineWorld`).

## How to run this plan

No `After`: it starts at once. Wave 1: slices 1 and 2 (disjoint files). Wave 2: slices 3 and 4, both after slice 1 (3 shares the frame route, 4 the sheet and box). Wave 3: slice 5, after 2, 3 and 4 (the box goes only once Jot ships). Each wave lands with `prd check --quick`; wave 3 runs the browser suite once (screens changed).

## Slice 1: The name Jot

Stack: no · Reads: docs/domain/assistant.md, docs/domain/components.md · Tests: component, unit · Blocked by: none · Model: sonnet · Check: apps/web/app/components/quick-entry/quickEntrySheet.browser.test.tsx

**US:** 2.

**Build** (PRD _Implementation decisions_, **Name**):

- `apps/web/app/components/quick-entry/quickEntryCopy.ts`: add `export const JOT = "Jot";`; `QUICK_ENTRY_PLACEHOLDER` becomes `"Jot down what happened…"`.
- `apps/web/app/components/quick-entry/QuickEntrySheet.tsx` `QuickEntrySheet`: `title={JOT}`.
- `apps/web/app/components/quick-entry/QuickEntryBox.tsx`: the `sr-only` `h2` reads `{JOT}`.
- `apps/web/app/routes/app/layout/route.tsx` `AppLayout`: the header `IconButton`'s `label={JOT}` (import from `~/components/quick-entry/quickEntryCopy`, not the folder index: the shell mustn't load the box, B-1071).
- `packages/data/src/db/schema/assistant/quickEntry.ts` `REPEATING_EVENT_MESSAGE`: "Jot can't make a repeating event, so this is only the first one. Make it a todo to repeat it."
- Tests: in `quickEntrySheet.browser.test.tsx`, `quickEntryCommand.browser.test.tsx`, `quickEntryShortcut.browser.test.tsx` the `"Quick entry"` button and dialog names become `"Jot"`. Any other test matching the old placeholder text or message (grep `Type what happened`, `Quick entry can't`: `packages/data/src/db/schema/assistant/quickEntry.test.ts` has one) follows.

**Acceptance criteria:**

- Component test (`quickEntrySheet`): the header button is named "Jot" and opens a dialog named "Jot" whose box shows the placeholder "Jot down what happened…".
- `quickEntryCommand` and `quickEntryShortcut` pass with the new names.

**Blocks:** 3, 4.

## Slice 2: Box tests through a test seam

Stack: no · Reads: docs/domain/components.md, docs/domain/timeline.md · Tests: component · Blocked by: none · Model: sonnet · Check: apps/web/app/routes/app/groups/timeline/timelineQuickEntry.browser.test.tsx

**US:** 8 (groundwork).

**Build** (PRD _Implementation decisions_, **Test seam**):

- New `apps/web/app/routes/app/groups/timeline/timelineWithBox.tsx` (test-only; a comment says so and that slice 5 fills it): `export * from "./route"; export { default } from "./route";`.
- `apps/web/app/routes/app/groups/timeline/timelineWorld.tsx`: add `TIMELINE_BOX_ROUTES`, a copy of `TIMELINE_ROUTES` whose timeline `module` is `timelineWithBox`; `openTimeline` takes a `box?: boolean` option that picks it.
- Every test file with a full-view test that types in the box switches, including files that also hold easy-mode tests (`timelineQuickEntry*`, `timelineEntryColours`, `timelineSymptomCatalog`, and any other file `grep -l 'What happened'` finds with a full-view test; a file of easy-mode tests only stays). The seam keeps the route's own guards from slice 5 on (`canWrite`, not easy mode), so mixed files and viewer tests are unaffected. Each switch: its own `import * as timeline from "./route"` becomes `"./timelineWithBox"`, or its `TIMELINE_ROUTES`/`openTimeline()` gets the box variant. One line per file; no test body changes.

**Acceptance criteria:**

- Every switched file passes unchanged in body; `timelineQuickEntry.browser.test.tsx` is the narrow check.
- Files holding only easy-mode tests are not switched.

**Blocks:** 5.

## Slice 3: The Jot circle in the tab bar

Stack: no · Reads: docs/domain/app-shell.md, docs/domain/components.md · Tests: component · Blocked by: 1 · Check: apps/web/app/routes/app/layout/tabBarJot.browser.test.tsx

**US:** 1, 6, 7, 10, 11.

**Build** (PRD _Implementation decisions_, **Jot icon**, **Tab bar**, **Header button**):

- New `apps/web/app/components/quick-entry/JotIcon.tsx` `JotIcon` (inline SVG, pen above a wave, `currentColor`, `aria-hidden`). Imported by its own path, never through the folder's index (the shell mustn't load the box, B-1071).
- `apps/web/app/routes/app/layout/SectionNav.tsx` `TabBar`: takes `jot: boolean`; two halves of `GROUP_SECTIONS` around a centre gap, the raised 68px circle button (`openQuickEntry`, `aria-haspopup="dialog"`, `aria-label` and `title` `JOT`, `data-tab-bar-jot`), a pill per half that slides within it and fades across; doc comment updated. The `<nav>` is `overflow-hidden` today: the raised circle sits outside that clip (the clip moves to an inner wrapper of the links and pills, or the circle is a sibling of the bar), so it isn't cut off.
- `apps/web/app/app.css`: `--tab-bar-bar` 3.5rem; `--tab-bar-height` adds the circle's overhang; `--tab-bar-glass` about 40% in both themes; the stronger blur; the circle's fill tokens (light navy, dark white).
- `apps/web/app/routes/app/layout/route.tsx` `AppLayout`: passes `jot={quickEntry}` to `TabBar`; the header button gets `JotIcon` and `max-sm:hidden` (keys unchanged).
- Existing `tabBarKeyboard`, `sectionNavPending`, `frame`, `headerFit` tests: adjust only where the bar's size or the phone header's button count is asserted.

**Acceptance criteria:**

- Component test (new `tabBarJot`, `frame: true`, phone width): Timeline and Providers before the circle and Medications and Planner after it in DOM order; the circle is a button named "Jot" that opens the dialog named "Jot"; at phone width the header has no Jot button, at `sm` it does; the pill sits in the current section's half; a reader sees the circle; easy mode has no tab bar and so no circle.
- `tabBarKeyboard` still passes (the bar, circle included, hides with the keyboard).

**Blocks:** 5.

## Slice 4: The centred window

Stack: no · Reads: docs/domain/ui-kit.md, docs/domain/assistant.md, docs/domain/components.md · Tests: component · Blocked by: 1 · Check: apps/web/app/components/ui/sheetPlacement.browser.test.tsx

**US:** 3, 4, 5, 11.

**Build** (PRD _Implementation decisions_, **Centred window**):

- `apps/web/app/lib/app-shell/keyboard.ts`: export `useKeyboardInset`, moved from `apps/web/app/components/ui/ToastView.tsx` (where it's private today); `ToastView` imports it. Behaviour unchanged.
- `apps/web/app/components/ui/Sheet.tsx` `Sheet`: `placement?: "full" | "center"` (default `"full"`, unchanged). `"center"`: centred card at every width, inset from the edges, height its content's up to the space above the keyboard (`useKeyboardInset`), centred in that space, height animated on `--motion` (none under reduced motion: `motion-safe:` or a `prefers-reduced-motion` check); doc comment updated.
- `apps/web/app/components/quick-entry/QuickEntrySheet.tsx`: `placement="center"`; focuses `field` when it opens (any opener).

**Acceptance criteria:**

- Component test (new `sheetPlacement`): a `"center"` sheet at phone width is a card narrower than the viewport, its height follows its content (adding lines grows it, removing shrinks it), it sits above a faked keyboard (a coarse pointer and a stand-in `visualViewport` whose height the test shrinks, as `tabBarKeyboard`'s `fakePhone` does); under reduced motion it has no height transition; the default placement is still full screen below `sm`.
- `quickEntrySheet` still passes, and checks that opening the window focuses the box; the toast tests still pass (the moved hook).

**Blocks:** 5.

## Slice 5: The timeline drops its box

Stack: no · Reads: docs/domain/timeline.md, docs/domain/assistant.md, docs/domain/components.md · Tests: component · Blocked by: 2, 3, 4 · Check: apps/web/app/routes/app/groups/timeline/timelineWelcome.browser.test.tsx

**US:** 8, 9.

**Build** (PRD _Implementation decisions_, **Timeline**, **Test seam**):

- `apps/web/app/routes/app/groups/timeline/route.tsx` `Timeline`: remove the full view's `QuickEntryBox` and `quickField`; `addEntry` calls `openQuickEntry` (from `~/lib/assistant/quickEntryOpen`); `afterWelcome` focuses the heading.
- `apps/web/app/routes/app/groups/timeline/timelineWithBox.tsx`: its default renders a `QuickEntryBox` (the loader's units, the route's group) above the timeline route's component, only where the route rendered it before: `canWrite` (viewers get none: the "viewers get no box" tests in `timelineQuickEntry`, `timelineQuickEntryNewItems`, `timelineQuickEntryTodos`) and not easy mode (the same `useEasyMode` call the route makes: `timelineSymptomCatalog`'s easy test keeps one box). The comment says it stands in for the window in box tests.
- Tests: `timelineWelcome` (dismissal focuses the heading; "Add an entry" on an empty Today opens Jot: needs the group layout or a probe of `useQuickEntryOpen`), the box-presence assertions in `timelineLayout` and `timelineHeader` (no box in the full view; easy still has its own), and `timelineRemembered`'s `listTop()`, which anchors on `main [data-quick-entry]`: anchor it on the entry list (or the Today card's bottom) instead.

**Acceptance criteria:**

- Component test (`timelineWelcome`): the full timeline has no "What happened?" box; dismissing the welcome focuses the "Timeline" heading; "Add an entry" opens Jot.
- `timelineLayout`, `timelineHeader`, `timelineRemembered` and the slice-2 box tests pass, the viewer tests unchanged; `timelineEasy` still finds easy mode's box.

**Blocks:** none.
