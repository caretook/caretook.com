# Plan: Fixes (ui)

Small UI fixes: look, layout, wording and flow. There is no PRD: this plan is the whole spec, and its orchestrator appends one slice per waiting item. Rules: [`plans/fixes-rules.md`](fixes-rules.md). Topic `fixes-ui`.

## Status

**From the user:**

- 2026-11-29 (relayed by the backlog session): "jot open time on initial click is still way too slow"; "move it to fixes-ui" (B-1140).
- 2026-11-29 (relayed by the backlog session): "Hold and send to UI fixes" (B-1144, when staging candidate rc/20261129-1733 braked); take it next.
- 2026-11-29 (relayed by the backlog session, after B-1145 and B-1147 were filed into fixes-ui): "wait for all of those before deploying staging again." Take them in the wave after 29; message the backlog session when each is in dev.
- 2026-11-29 (relayed by the backlog session): "add all those ui nits to running fixes-ui or its next wave so they get picked up soon" (B-1138, B-1139).

**History:** earlier hand-offs and landed waves' rows are in [`plans/fixes-ui-history.md`](fixes-ui-history.md) (`pnpm prd status-trim`).

Landing mode: **run everything through** (started run-through, 2026-11-22; resumed run-through 2026-11-24). Start every ready slice, land each green wave, clean up; questions and reports only through `pnpm prd ask`.

Notes for every wave:

- Run checks with `NODE_OPTIONS=--max-old-space-size=6144` until B-576 is confirmed fixed.

**Hand-over (2026-11-29, twelfth session):** none in flight (slice table below). **Wave 35 landed 2026-11-29** as dev e4fb312b8 through PR #489 (`--no-review`: Codex out of credits), CI components green on the synced tip (runs 46352981338, then 46353624468 on b356e183), on an unsynced tip. Slices 147 (B-1213: `useHashMotion` in the marketing layout route; 46a3dd348), 148 (B-1216: primary icons take `text-primary-ink`; 55eab7e81), 149 (B-1217: the checked feeling tile is a solid primary fill, decided by skeptic s164, a623 for the user's veto; 3eeecb8a0), all opus. Browser: marketing, ui pass (no `--suite`: the user wants it asked first). Docs folded into marketing, ui-kit (ui-kit is at its 10 KB budget: trim before adding). Slice worktrees removed. to-test/2026-11-29-2339-fixes-ui.md; report filed. **Next:** B-1221 (marketing jump links' hover text in dark, `PageSections.tsx`). Browser checks: one check per `risa browser` call. Landing mode: run everything through.

| Slice | Item | State | Merge |
| ----- | ---- | ----- | ----- |

**Wave 34 landed 2026-11-29** as dev f825fa485 through PR #487 (`--no-review`: Codex out of credits), CI components green (run 46350523619, 39124833; docs only after), on an unsynced tip. Slices 144 (B-1210: `text-primary-ink` for primary text; `CHOICE_TILE` sets daisyUI's `--btn-rest-fg`; de31175ef), 145 (B-1211; f31daf44b), 146 (B-1212; 653c7d96b), all opus. Browser: ui, marketing, app-shell, layout-offline pass (no `--suite`: the user wants it asked first). `datastore:reset` was refused by the permission classifier, so the stack was only migrated and seeded. Docs folded into marketing, ui-kit. Slice worktrees removed. to-test/2026-11-29-2310-fixes-ui.md; report filed.

**Wave 32 landed 2026-11-29** as dev b7a921acd through PR #470 (`--no-review`: Codex out of credits), CI components green on the synced tip (run 46333074368, 6e47ec744; first run 46331140321 failed sectionAccents, fixed in c76c09cd1). Slices 137 (B-1168 footer-nav tabs with the sliding `[data-tab-pill]`; opus, 5727b11a5), 138 (B-1161 locked two-factor sign-in message; opus, b95f9fae0), 139 (B-1171 Unselect all / Select all in the booklet picker; opus, e6cdf7047), 140 (B-1172 `PrintControls`/`BookletLink` on the three print pages; opus, 9d3bf181f). Browser `--changed`: ui pass (no `--suite`: the user wants it asked first); stack migrated, not reset. Docs folded into ui-kit, booklet. Slice worktrees removed. to-test/2026-11-29-2015-fixes-ui.md; report a600 filed. Wave 31's hand-over is in the history.

**Wave 28 landed 2026-11-29** as dev adfa136 through PR #432. Slices 124 (B-1126 centred `Sheet` inside `useViewportInsets`; opus, fcc309488), 125 (B-1128 `openQuickEntry` `flushSync` + focus in the tap; opus, a446723f5), 126 (B-1136 pull spinner at the top, `html` primary while pulled; opus, 090242e73), 127 (B-1138 fixed header shrinking on scroll, `--app-header-h`; opus, 35680bf84, CI fix 2a6d4f999 for `staff` and `timelineBlank`), 128 (B-1139 toast region placement; opus, 6ba81b705), 129 (B-1140 `useQuickEntryWarm`/`useQuickEntryReads`, ~11 live reads held per group page after idle; opus, 660c44e22). Browser `--changed`: 4/4 pass after `datastore:reset` (no `--suite`). Slice worktrees removed.

**Wave 25 landed 2026-11-28** as dev ca413eb91 through PR #381 (Codex clean on 03f5566 after 2 rounds; docs fold after it), CI components green (run 46217822666, 03f5566c); landed on an unsynced tip (dev's 2 commits shared no file). to-test/2026-11-28-2204-fixes-ui.md; report filed. Slices 116 (B-1084 pass log ⋯ via `EntryMenu`, `usePassLogRemoval`, Undo re-logs via `relogPassLog`; opus, c02cc7195), 117 (B-1085 condensed `ASIDE_CLASS[look]` one 24px line, ⋯ and avatar side by side; opus, d25eaac6f), 118 (B-1091 `ListFilter`; sonnet, b2115bcbe), 119 (B-1048 symptom and tag counts link; opus, 4f9dbe973), 120 (B-1047 `usePullToRefresh`, standalone only; opus, c839dee42, Codex fix bd408070c), 121 (B-1070 meta 'the free shared care journal', decided by skeptic s120, ask a474; sonnet, b29c9b39b). Browser `--changed`: 5/5 pass after `datastore:reset` (sync had brought migrations: reset after every sync that brings them). Codex follow-ups: B-1099 (Undo re-logs as new rows, credited to the undoer, drops tags), B-1100 (delete under a filter deletes only the visible doses), both fixes-bug. Docs folded into timeline, app-shell, marketing. Slice worktrees removed. Waiting: B-1052 (todo Undo as the shared toast) until code-health-6 frees `routes/app/groups/planner/` (its hot files): slice table above: none in flight.

## Wave 1 (written 2026-11-22 by the orchestrator, from the triaged fixes-ui items)

Every slice: no migration, no dependency, and no edits under `components/ui/`, `app.css`, `lib/app-shell/`, `lib/timeline/entryDisplay.ts` or `routes/dev/ui/` (ui-kit-3 is running). If a fix can't be done without one, stop and say so in the hand-off.

## Slice 1: Planner call and directions icons sit under the time (B-256)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/appointments.md · Tests: component

**Problem.** On the Planner schedule, the call and directions icons sit beside the title and description, which takes width on a phone.

**Build.** In `routes/app/groups/planner/UpcomingRow.tsx`, move `ContactActions` under the time, so the title and description get the row's full width.

**Acceptance criteria.**

- [ ] Component test (`planner.browser.test.tsx`): a row with a contact shows its call and directions actions inside the time column.
- [ ] A row with no contact leaves no empty gap under the time.

## Slice 2: Planner owner pill sits under the time (B-416)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/todos.md · Tests: component

**Blocked by:** slice 1.

**Problem.** The owner pill under the title makes Planner and Planner list rows too busy.

**Build.** Move the owner pill below the time/date field on the Planner's rows (`UpcomingRow.tsx`, `PlannerTodoRow.tsx`, whichever show it). Keep its filter behaviour. Stack it with slice 1's actions in the same column.

**Acceptance criteria.**

- [ ] Component test: the owner pill renders in the time column, not under the title, and still filters when it did before.

## Slice 3: Planner tabs become Upcoming, Past, Todos (B-538)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/appointments.md, docs/domain/todos.md · Tests: component

**Problem.** The Upcoming and Past chips read as filters, and the Planner tab always links back to Upcoming.

**Build.** In `routes/app/groups/planner/PlannerHeader.tsx`, the main pill tabs become Upcoming | Past | Todos, and the chip row goes. The Planner heading names the section. The filter button sits beside the tabs on Upcoming. Routes stay `/planner` and `/planner/past`. Switching to Todos and back returns to Past if Past was the last view.

**Acceptance criteria.**

- [ ] Component test: the three tabs render, each marks itself current on its route, and the old chips are gone.
- [ ] Component test: the filter button shows on Upcoming, beside the tabs.
- [ ] Component test: Past, then Todos, then back lands on Past.

## Slice 4: Timeline day header keeps its actions on the right (B-412)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md, docs/domain/care-periods.md · Tests: component

**Problem.** The day header's plus button isn't at the far right, so its actions are split.

**Build.** In `routes/app/groups/timeline/DayHeader.tsx`, put the plus button at the far right, swapping with the care period. The "change" link that adds a care period becomes an icon button with an accessible name.

**Acceptance criteria.**

- [ ] Component test: the plus button is the header's last action.
- [ ] Component test: the care period control is an icon button, found by its accessible name, and still opens the care period flow.

## Slice 5: Easy mode button lines up with the Timeline title (B-519)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md · Tests: component

**Problem.** At phone width, the Easy mode toggle sits lower than the Timeline heading.

**Build.** Align the toggle with the title's row (same vertical center) in `TimelineHeader.tsx` or `EasyModeToggle.tsx`, wherever the offset comes from. Layout only.

**Acceptance criteria.**

- [ ] Component test (`timelineHeader.browser.test.tsx`) at phone width: the toggle's and heading's vertical centers match within 1px.

## Slice 6: Past providers are no longer collapsed (B-413)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/providers.md · Tests: component

**Problem.** Collapsing past providers on the list breaks search, and the list is never long enough to need it.

**Build.** In `routes/app/groups/providers/DirectoryResults.tsx` (and `route.tsx` if it holds the state), always show past providers, keeping their section label. Remove the collapse state.

**Acceptance criteria.**

- [ ] Component test: past providers show with no expand step.
- [ ] Component test: a search matching only a past provider shows that provider.

## Slice 7: Provider contact links move to the details sheet (B-422)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/providers.md · Tests: component

**Blocked by:** slice 6.

**Problem.** Contact links in the provider rows make it hard to know what to click. People usually want the notes open while they make contact.

**Build.** Remove the contact information and links from `ProviderListItem.tsx`, so a row has one click target that opens the details sheet. Make sure the sheet shows each contact as a working link (call, email, directions), adding any that are missing.

**Acceptance criteria.**

- [ ] Component test: a provider row shows no contact details or links.
- [ ] Component test: the details sheet shows working `tel:`, `mailto:` and map links for a provider that has them.

## Slice 8: Medication type pill floats right (B-421)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/medications.md · Tests: component

**Problem.** The type pill on medication list items doesn't sit at the right of the row.

**Build.** In `routes/app/groups/medications/MedicationListItem.tsx`, align the type pill to the row's right edge. A long name wraps or truncates without pushing it off the row.

**Acceptance criteria.**

- [ ] Component test (`medicationList.browser.test.tsx`) at phone width: the pill's right edge sits at the row content's right edge, with a long name too.

## Slice 9: Linked lists don't flash an empty state while loading (B-319)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/sync.md, docs/domain/providers.md · Tests: component

**Problem.** From a code review, not re-verified: a provider's linked entries show "No notes or events yet", and linked todos show "Former member", before the first watch answers, because the queries start from empty rows (`routes/app/groups/provider/LinkedEntries.tsx`, `components/todos/useLinkedTodos.ts`).

**Build.** Verify each first; say in the hand-off if one is stale. Tell "not answered yet" apart from "answered, empty", and render neither the empty state nor the fallback name until the first answer. Use what `useLiveQuery` already offers if it can; a change to the hook itself is out of scope unless it is under neither hot path and stays additive.

**Acceptance criteria.**

- [ ] Component test: before the first answer, neither "No notes or events yet" nor "Former member" shows.
- [ ] Component test: after an empty answer the empty state shows, and after a real answer the real name shows.

## Wave 2 (written 2026-11-22 by the orchestrator, from the triaged fixes-ui items)

Every slice: no migration, no dependency, and no edits under `components/quick-entry/` or `routes/app/groups/timeline/timelineQuickEntry*` (quick-entry-2 is running) or the test-gates hot files. Loops don't edit `docs/`; the orchestrator folds wording and decisions in at landing. If a fix can't be done within this, stop and say so in the hand-off.

## Slice 10: Danger text meets 4.5:1 in light (B-536)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md · Tests: component

**Problem.** Menu's danger item and `buttonClass`'s `dangerQuiet` use `text-error` (about 2.9:1 in light). `DateTimeField`'s placeholder segments, at 60% opacity, are a little under 4.5:1 on the light field fill.

**Build.** Use `text-error-ink` in `components/ui/Menu.tsx` and `components/ui/buttonClass.ts`. Lift the placeholder segments in `components/ui/date/DateTimeField.tsx` to the `text-faint` tone.

**Acceptance criteria.**

- [ ] Component test: a danger menu item and a `dangerQuiet` button carry `text-error-ink`, not `text-error`.
- [ ] Component test: a `DateTimeField` placeholder segment uses the `text-faint` tone.

## Slice 11: Planner tabs are named for what they hold (B-575)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md · Tests: component

**Problem.** The Planner tabs' nav is still labelled "Planner or todos", but its tabs are Upcoming, Past and Todos.

**Build.** Change the label in `routes/app/groups/planner/PlannerHeader.tsx` to "Upcoming, past or todos". Update every selector that names it: `planner.browser.test.tsx`, `todos.browser.test.tsx`, `sectionAccents.browser.test.tsx`, `easyRolePages.browser.test.tsx` and `scripts/browser-checks/roundtrip.spec.mjs`.

**Acceptance criteria.**

- [ ] Component test: the Planner's tab nav is found by the name "Upcoming, past or todos".
- [ ] No "Planner or todos" remains in the repo outside `plans/` and the backlog.

## Slice 12: One word in the app: Event (B-537)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/appointments.md, docs/domain/todos.md, docs/domain/timeline.md · Tests: component

**Problem.** The Planner says "Appointment" where the Timeline says "Event", for the same thing.

**Build.** Wording only: the stored kind stays `event`; ids, routes, table names, code identifiers and URLs stay as they are. Rename visible text to Event in the Planner Add menu and Show filter (`PlannerHeader.tsx`, `upcomingFilters.ts`), `ProviderVisitPrep.tsx`, `TodoLinkFields.tsx`, `todo/TodoLinks.tsx`, the Today card and its status text, `EasyNow`, `FeedCard.tsx`, `calendarPage.ts`, `reminderChoices.ts`, visit prep copy and the `routes/dev/ui/` samples. Use "Upcoming event" or "Past event" only on the entry page heading (`entryHeading` in `entryPage.ts`), the Today card's next line and the todo form's picker. Leave marketing pages and health-data-privacy text alone. If the calendar's generic "Appointment for …" text is also produced on the server, change it there too and say so in the hand-off.

**Acceptance criteria.**

- [ ] Component test: the Planner Add menu offers "Event" and no "Appointment".
- [ ] Component test: the entry heading reads "Upcoming event" or "Past event" by timing, and the todo picker's placeholder says events.
- [ ] A search of visible strings outside marketing and privacy text finds no "Appointment"; the hand-off lists any kept on purpose.

## Slice 13: Hour-first time picker (B-535)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md, docs/domain/components.md, docs/domain/medications.md, docs/domain/appointments.md · Tests: component

**Blocked by:** slice 10.

**Problem.** Nearly every time entered is on the hour, but the native time input takes fiddling, and the iPhone wheel ignores `step`.

**Build.** Add a small shared picker in `components/ui/`: an hour select and a 00/15/30/45 minute select, on native `<select>`s so it works on phones. A new value defaults to the current hour at :00. A saved off-grid time such as 08:10 stays intact and shows as an extra minute option. Use it for medication dose times (`medications/ScheduleFields.tsx`), pass time (`passes/PassForm.tsx`), todo due time (`todos/TodoForm.tsx`) and series edit times (`components/repeat/SeriesEditSheet.tsx`). Give event Starts and Ends (`components/schedule/ScheduleFields.tsx`, so scheduling and `RescheduleSheet` too) the same default and 15-minute minutes. The logs (`DoseForm`, `EntryForm`, `PassLogForm`), `PeriodForm` and `VisitPrepSheet` keep the current minute.

**Acceptance criteria.**

- [ ] Component test: a new picker shows the current hour at :00 and offers 00, 15, 30 and 45.
- [ ] Component test: a saved 08:10 shows and submits as 08:10 until changed.
- [ ] Component test: each named form submits the same time format it did before.
- [ ] Component test: a log form still defaults to the current minute.

## Slice 14: Unsaved changes aren't lost by accident (B-316)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md, docs/domain/components.md · Tests: component

**Blocked by:** slice 13.

**Problem.** A click outside, Escape or Back silently discards a half-filled sheet, such as a medication, emergency or provider form.

**Build.** Give `components/ui/Sheet.tsx` an opt-in unsaved-changes guard, working with the navigation hold in `useSheetExit.tsx`. When the form differs from its starting values, a click outside, Escape, Close or Back opens the kit's `ConfirmDialog` ("Discard changes?", with Keep editing and Discard). An unchanged form closes as it does today, and a successful save never prompts. Wire it into every sheet that edits data, including medications, passes, allergies, periods, profile sections, conditions, providers, timeline entries, doses and todos. Leave read-only and filter sheets alone. Quick entry stays out of scope.

**Acceptance criteria.**

- [ ] Component test: a changed form asks before closing on Escape, a click outside, Close and Back; Keep editing keeps the values, Discard closes.
- [ ] Component test: an unchanged form closes without asking.
- [ ] Component test: saving a changed form closes without asking.
- [ ] Component test: the sheet's exit motion and focus return still work after Discard.

## Wave 3 (written 2026-11-22 by the orchestrator, from the triaged fixes-ui items)

Every slice: no migration, no dependency, and no edits to the hot files of test-gates or assistant-access (`pnpm backlog prd list`), including `routes/app/groups/settings/assistants/`. Loops don't edit `docs/`. If a fix can't be done within this, stop and say so in the hand-off.

## Slice 15: Stepping the hour past 11 AM reaches 12 PM (B-585)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md, docs/domain/appointments.md · Tests: component

**Problem.** In `DateTimeField`, React Aria's 12-hour segment wraps inside AM/PM, so stepping up from 11 AM gives 12 AM the same day, and Ends then shows "Must be after the start".

**Build.** In `components/ui/date/DateTimeField.tsx`, make the hour segment's arrow-key stepping move through the day's 24 hours: 11 AM up is 12 PM, and 12 PM down is 11 AM. The date never changes: 11 PM up wraps to 12 AM on the same day, and 12 AM down to 11 PM, as they do today. Typing into the segment and the AM/PM segment behave as before.

**Acceptance criteria.**

- [ ] Component test: ArrowUp from 11 AM gives 12 PM, and ArrowDown from 12 PM gives 11 AM.
- [ ] Component test: ArrowUp from 11 PM gives 12 AM on the same date.
- [ ] Component test: an event from 10 AM to 11 AM, with Ends stepped up, shows 12 PM and no "Must be after the start".

## Slice 16: Planner event card gets a footer for its actions (B-592)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/appointments.md, docs/domain/todos.md · Tests: component

**Problem.** On a phone, `UpcomingRow`'s 5.5rem time column wraps the time and stacks call, directions and initials into a tall block.

**Build.** In `routes/app/groups/planner/UpcomingRow.tsx`, drop the time column. The kind icon sits on the left and the ⋯ menu on the right. The time runs on one line above the title, with the repeat mark beside it; then the title, with-line and address at full width, without the address line's duplicate map pin. A footer row holds labelled Call and Directions buttons on the left and the author's initials on the right. A card with no actions has no footer, and its initials end the last line. Keep the whole-row link, filter links, read-only Easy mode and the cancelled state. Compare `PlannerTodoRow.tsx`: match it only if it shares the same column problem, and say in the hand-off which you did.

**Acceptance criteria.**

- [ ] Component test at phone width: the time renders on one line above the title, with the repeat mark beside it.
- [ ] Component test: a card with a contact shows labelled Call and Directions in a footer, with the initials on the right.
- [ ] Component test: a card with no actions has no footer, and its initials still show.
- [ ] Component test: the address line has no map pin of its own.
- [ ] Component test: the whole-row link, filter links, Easy mode's read-only card and the cancelled state still work.

## Slice 17: The remaining sheets guard unsaved changes (B-603)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md, docs/domain/components.md, docs/domain/care-groups.md, docs/domain/providers.md · Tests: component

**Problem.** Slice 14 left `InviteSheet`, `InviteLinks`, provider import, `RepeatSheet` and `VisitPrepSheet` without the discard prompt.

**Build.** Pass `Sheet`'s existing `guardChanges` in `routes/app/groups/settings/members/InviteSheet.tsx`, `InviteLinks.tsx`, `routes/app/groups/providers/import/route.tsx`, `components/repeat/RepeatSheet.tsx` and `components/visitPrep/VisitPrepSheet.tsx`. Verify each first: one that holds no editable form, or isn't a `Sheet`, stays as it is and the hand-off says why. No change to the guard itself (B-601 and B-602 cover its gaps in fixes-bug). A successful save, send or import never prompts.

**Acceptance criteria.**

- [ ] Component test, for each sheet wired: a changed form asks before closing, and Discard closes it.
- [ ] Component test, for each sheet wired: an unchanged form closes without asking.
- [ ] Component test: a successful invite and a successful import close without asking.

## Wave 4 (written 2026-11-24 by the orchestrator, from the triaged fixes-ui items)

Every slice: no migration, no dependency, and no edits to symptom-catalog's hot files (`pnpm backlog prd list`): the timeline's `FilterSheet.tsx`, `TimelineFilters.tsx`, `SymptomFields.tsx`, `FeelingFields.tsx`, `daySummary*`, `components/quick-entry/`, `lib/timeline/timelineFilters.ts`, `lib/timeline/timeline.sync.ts`, `lib/appointments/visitPrep*`. Loops don't edit `docs/`; the orchestrator folds wording and decisions in at landing. Each slice's backlog item (`pnpm backlog show B-<n>`) holds the user's notes: read them, and where a later note replaces an earlier one, the later wins. If a fix can't be done within this, stop and say so in the hand-off.

## Slice 18: Change care period sits left of the period icon (B-618)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md, docs/domain/care-periods.md · Tests: component

**Problem.** On Today's day header, Change sits after the period text, so Today's period shifts left of the same period on the days below.

**Build.** In `DayPeriod` (`routes/app/groups/timeline/DayHeader.tsx`) the order becomes [Change] [period icon] [text] [+]. Only a button move (the user's last note on B-618): keep the group right-aligned, add no column or fixed width. A long name at phone width and Easy mode still wrap cleanly.

**Acceptance criteria.**

- [ ] Component test: on Today, Change comes directly before the period icon, and + stays last.
- [ ] Component test: a day without Change (a past day, a read-only viewer) renders icon, text and + in the same order.

## Slice 19: Menu section headings get room above them (B-663)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md · Tests: component

**Problem.** In a sectioned menu, a section heading sits so close to the item above that it reads as part of the previous group (Day summaries under Cards in the Timeline view menu).

**Build.** Fix it once in the shared `components/ui/Menu.tsx` section heading: a clear gap above every heading but the first (a divider too if it reads better), so every sectioned menu gets it. `TimelineViewMenu.tsx` only if it overrides the spacing.

**Acceptance criteria.**

- [ ] Component test: a heading after another section sits at least 8px below the last item above it; the first heading keeps its current spacing.

## Slice 20: Medications Print menu text fits its box (B-702)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md, docs/domain/medications.md · Tests: component

**Problem.** The Print menu's item text ("Every medication, and who to call") crowds or overflows the 224px menu.

**Build.** Widen `routes/app/groups/medications/PrintMenu.tsx` to `Menu`'s `width="lg"`. Check `GroupMenu` and `TimelineViewMenu`, which share the item layout, and widen only one whose text also crowds; say which in the hand-off.

**Acceptance criteria.**

- [ ] Component test at phone width: every Print menu item's text fits inside the menu (no item's scroll width exceeds its client width) and the menu stays inside the viewport.

## Slice 21: Planner empty lists have no icons (B-682)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md · Tests: component

**Problem.** The icons in the Planner tabs' empty lists look goofy.

**Build.** Stop passing `emptyMark` to `EmptyState` in `routes/app/groups/planner/UpcomingList.tsx` (Upcoming and Past) and `routes/app/groups/todos/TodoSections.tsx` (Todos), so all three show the quiet text line. Other screens keep their icons; keep the prop wherever something still uses it. Update tests that expect the icon.

**Acceptance criteria.**

- [ ] Component test: the empty Upcoming, Past and Todos tabs show their text and no icon.

## Slice 22: The current tab fills its whole section (B-683)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md, docs/domain/app-shell.md · Tests: component

**Problem.** The tab selector and the phone bottom menu show each entry as its own rounded button; the user wants the whole section to highlight.

**Build.** `components/ui/TabNav.tsx`: a segmented bar with no inset padding, gap or per-link rounding, so the current and hover fills reach the section edges, clipped by the bar's outer shape. The phone `TabBar` in `routes/app/layout/SectionNav.tsx` likewise: each link an equal `flex-1` full-height section with no rounding, the bar `overflow-hidden`. Desktop `SectionNav` stays as it is. Keep section accents, count badges, sideways scrolling, touch targets of at least 44px, `aria-current`, labels, the safe-area position and spacer, and use an inset focus ring so clipping doesn't hide it. Update the components' comments.

**Acceptance criteria.**

- [ ] Component test: the current TabNav link's box reaches the bar's top and bottom edges, and `TabNav.browser.test.tsx`'s dark contrast test still passes.
- [ ] Component test: TabBar links share the bar's width equally, are at least 44px tall, and the current one is marked `aria-current`.

## Slice 23: Installed iOS app: the bottom bar sits near the screen's bottom (B-763)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/app-shell.md · Tests: component

**Blocked by:** slice 22.

**Problem.** In the installed PWA on iOS the phone bottom bar floats too high above the screen's bottom edge.

**Build.** In `TabBar` (`routes/app/layout/SectionNav.tsx`), find where the bottom offset stacks a fixed gap on top of `env(safe-area-inset-bottom)` (and `viewport-fit` in `root.tsx` if relevant), and change it so the bar sits just above the home indicator: the safe area, plus at most a small gap, not both at full size. The page spacer follows the same value. Browsers without an inset keep today's position. Say in the hand-off what you could not check without an iPhone.

**Acceptance criteria.**

- [ ] Component test: with a simulated bottom inset (a CSS variable or style override), the bar's bottom offset is the inset plus at most 8px; with no inset it is unchanged.

## Slice 24: Care period types in a two-column grid (B-685)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md, docs/domain/care-periods.md · Tests: component

**Problem.** Where is care now? shows ten options as a wrapping row of joined buttons, which looks cluttered.

**Build.** Add a grid layout to `components/ui/ChoiceGroup.tsx` (a small option; other ChoiceGroups keep their joined row) and use it in `routes/app/groups/periods/PeriodForm.tsx`: ten plain text options in two equal columns, five rows, at phone and desktop widths, one clear selected state. Keep native radios (name, arrow keys, the radiogroup and its error), the URL prefill, the edit value and Other's Label field. The longest labels fit at phone width without truncating.

**Acceptance criteria.**

- [ ] Component test at phone width: the ten options lay out in two equal columns of five, and none is truncated.
- [ ] Component test: picking Other still shows the Label field, and existing period tests that pick a type as a radio pass.

## Slice 25: Provider phone type is a dropdown with Custom (B-686)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md, docs/domain/providers.md · Tests: component

**Problem.** A provider's phone type is a free-text box.

**Build.** Give the shared `components/contact/PhoneFields.tsx` an option for a label select, used only by `ProviderForm` (add and edit); the recipient and user contact forms keep the text input. A native select: blank, Office, Mobile, Front desk, Nurse line, After hours, Refills, Fax, Custom. Custom reveals a text input (phoneLabel limit 40) and moves focus to it. Each row still posts one `phoneLabel`, in order, so `phonesFromForm` and row errors keep working. On edit, a stored label matching an option selects it; any other opens Custom with its text. Check the row at phone width.

**Acceptance criteria.**

- [ ] Component test: choosing Nurse line saves the label "Nurse line"; choosing Custom and typing "Billing" saves "Billing".
- [ ] Component test: editing a provider whose phone is labelled "Billing" shows Custom with "Billing"; a blank label stays blank.
- [ ] Component test: the recipient contact form still has a text label input.

## Slice 26: Saving a new provider opens its page (B-687)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/providers.md, docs/domain/app-shell.md · Tests: component

**Blocked by:** slice 25.

**Problem.** After Add a provider, the sheet returns to the list instead of the new provider.

**Build.** `routes/app/groups/providers/new/route.tsx`: return the id `createProvider` already gives (a route-local result type, or widen `ActionResult` additively), pass it to the new sheet's `onDone`, and navigate to `appUrls` provider page with `replace`. Cancel, Escape and a tap outside still close to where the user was. It stays local and offline. Edit is unchanged; `ProviderForm` stays navigation-free. Shape the id return so slice 27 can reuse it.

**Acceptance criteria.**

- [ ] Component test (`providerSheets.browser.test.tsx`): saving a new provider lands on its page, and Back goes to the directory, not the form.
- [ ] Component test: cancelling the new provider sheet returns to the list.

## Slice 27: Saving a new medication opens its page (B-688)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/medications.md, docs/domain/app-shell.md · Tests: component

**Blocked by:** slice 26.

**Problem.** After Add a medication, the sheet returns to the tab instead of the new medication.

**Build.** Same as slice 26 for `routes/app/groups/medications/new/route.tsx`, reusing its id-return approach: navigate to `appUrls.medication` with `replace`, so Back goes to the tab the sheet opened over. Cancel, Escape and a tap outside still close to that tab. If the conditions step refuses after the medication is written, still land on the new medication's page with the error shown there or said in the hand-off, never inviting a duplicate save. `MedicationForm` stays navigation-free.

**Acceptance criteria.**

- [ ] Component test (`medicationForm.browser.test.tsx`): saving a new medication lands on its page; Back returns to the tab it opened over.
- [ ] Component test: cancelling returns to that tab.

## Slice 28: A new medication starts on As needed (B-674)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/medications.md · Tests: component

**Blocked by:** slice 27.

**Problem.** The full Add medication form starts on At set times; the user wants As needed by default.

**Build.** In `components/medications/ScheduleFields.tsx`, a new medication starts on As needed; an existing one keeps its schedule. Switching to At set times still offers the same starting slots (`scheduleSlots.ts`). The choice stays visible. Update the form tests that assume the old default.

**Acceptance criteria.**

- [ ] Component test: a new medication form shows As needed selected and saves as needed without touching the field.
- [ ] Component test: switching to At set times shows the usual starting slots; editing a scheduled medication still shows At set times.

## Slice 29: Condition names suggest from the first typed letter (B-668)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md, docs/domain/components.md, docs/domain/profiles.md · Tests: component

**Problem.** Add a condition opens an unfiltered list of names as soon as the field is focused.

**Build.** Add an option to the shared `components/ui/ComboBox.tsx` (for example `menuTrigger="input"` with no list for an empty field), used only by `ConditionNameField`; the other pickers keep browsing on focus. Nothing on focus with an empty field; the first character opens the list filtered by the existing word-prefix match; clearing closes it. If the list also fails to open on the first character, fix that too. Name the option so the allergy and medication name fields (B-672, B-673) can reuse it.

**Acceptance criteria.**

- [ ] Component test: focusing the empty condition name opens no list; typing "d" opens a list of matching names only; clearing the field closes it.
- [ ] Component test: a provider picker still opens its list on focus.

## Slice 30: What can each role do? (B-677)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/care-groups.md · Tests: component

**Problem.** The role pickers put each role's description only in an option `title`, which phones don't show.

**Build.** The user's decision: a "What can each role do?" link beside the Role label, opening a native `<dialog>` (the kit's dialog if there is one) that lists every role with what it can see and change, in plain words. Use it in `InviteSheet.tsx`, `InviteLinks.tsx` and `MembersList.tsx` (one shared piece beside `RoleOptions.tsx`); the native selects stay. Keep the selected role's short help line in the invite forms and add it where missing. Rewrite the thin `GROUP_ROLES` wording (`packages/data/src/constants/roles.ts`) and check each line against docs/domain/care-groups.md; list the final wording in the hand-off. The dialog opens from inside the invite sheet: check focus return and stacking. Staff `/admin` pickers are out of scope.

**Acceptance criteria.**

- [ ] Component test: the link beside Role opens a dialog naming every role with its description, and closing it returns focus to the link, inside the invite sheet too.
- [ ] Component test: Manage members shows the same link.

## Slice 31: Member cards show full names and details (B-678)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/care-groups.md · Tests: component

**Blocked by:** slice 30.

**Problem.** On the Members page, names and history lines are truncated ("Robert Bo ...", "Joined Nov...") because the role select and Leave/Remove squeeze them.

**Build.** Redo `MemberItem` (`settings/members/MembersList.tsx`): identity (avatar, full name, relationship, history) on its own line, role and actions below it, or right-aligned only where there is room. Long names wrap rather than cut. Tidy the error line, and fold the nested What this group sees form on your own card behind a disclosure so it doesn't dominate. Keep badges, relationship, contact lines, the offline state and slice 30's link.

**Acceptance criteria.**

- [ ] Component test at phone and desktop widths: a long member name and its history line are not truncated (scroll width equals client width).
- [ ] Component test: role change, Leave and Remove still work, and your own card's sharing form still opens and saves.

## Slice 32: Dismissing the setup card keeps keyboard focus (B-629)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md · Tests: component

**Problem.** Dismissing the Getting started card removes the focused button with it, so focus falls to the body.

**Build.** In `routes/app/groups/timeline/GettingStartedCard.tsx` (and `route.tsx` if it owns the state), move focus on dismiss to a sensible next place: the quick entry box if present, else the Timeline heading (with `tabIndex={-1}`). Don't edit `components/quick-entry/`; focusing it from outside through an existing ref or id is fine.

**Acceptance criteria.**

- [ ] Component test: after dismissing the card with the keyboard, `document.activeElement` is the chosen target, not `body`.

## Slice 33: Medication page Back returns to where you came from (B-699)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/medications.md, docs/domain/app-shell.md · Tests: component

**Problem.** The medication page's Back always goes to the Medications list.

**Build.** Pass the origin (URL and label) in link state, as `todo/route.tsx` does with `listSearchFromState`, from the links that open a medication: Schedule, the list, the passes list, a provider, a todo, search, a condition, timeline entries (`MedicationEntryText`). Not a bare `navigate(-1)`: it must survive sheets opened over the page and keep the origin's filters. `medication/route.tsx`'s `BackLink` names the origin (Schedule, Timeline, Search…). A direct load or a link without state falls back to the Medications list. Deleting still goes to the list. Skip any link in a symptom-catalog hot file and say so.

**Acceptance criteria.**

- [ ] Component test: opening a medication from Schedule shows Back "Schedule" and returns there; from search, Back returns to the same search.
- [ ] Component test: a direct load shows Back "Medications" to the list.

## Wave 5 (written 2026-11-24 by the orchestrator, from the triaged fixes-ui items)

Every slice: no migration, no dependency. Only worker-watch (tooling) runs beside us, so no app hot files are taken. Where a backlog note says "check on a phone", name it in the hand-off as a hand test; the agent can't do it.

## Slice 34: Manage allergies on the Profile page (B-594)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/profiles.md, docs/domain/medications.md · Tests: component

**Problem.** Allergies are managed under Medications, but an allergy is a fact about the care recipient.

**Build.** Add an Allergies section to the Profile page beside Conditions (`routes/app/groups/profile/`, modelled on `ConditionsSection.tsx`), with add, edit, remove and No known allergies, for the same roles as today, reusing `medications/allergies/AllergyForm.tsx` and `allergyActions.ts` (move them under `profile/allergies/` if that reads better). It must work offline as Conditions does. The Medications list and each medication page keep a read-only allergy summary (`components/medications/AllergiesRegion.tsx`) with a Manage link to Profile; severe allergies stay prominent. The old allergy URLs redirect to the Profile section (or keep working). Printed sheets, the emergency sheet and the connector view don't change. No migration: `recipient_allergy` already syncs.

**Acceptance criteria.**

- [ ] Component test: the Profile page lists allergies and can add, edit and remove one, and set No known allergies, offline from the local database.
- [ ] Component test: the Medications summary is read-only, keeps a severe allergy prominent, and its Manage link goes to Profile.
- [ ] Component test: a viewer sees allergies on Profile with no edit controls.
- [ ] The old allergies URL lands on the Profile section.

## Slice 35: Allergy fields suggest as you type (B-672)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/profiles.md · Tests: component, unit

**Blocked by:** slice 34 (moves the form), slice 36 (the shared matcher).

**Problem.** "Allergic to" and "Reaction" are plain text inputs; conditions suggest as you type.

**Build.** Both fields use the ComboBox `opensOn="typing"` option (slice 29) like `ConditionNameField.tsx`: nothing on focus with an empty field, the first character opens the filtered list, clearing closes it, free text always allowed. Substances: the group's own first, then a curated list of common drug, food and environmental allergens worded as a family would. Reactions: the group's own first, then common reactions (hives, rash, swelling, trouble breathing, nausea…). Use slice 36's shared matcher (word-prefix, accent- and case-insensitive, de-duplicated). Keep within `ALLERGY_LIMITS`.

**Acceptance criteria.**

- [ ] Unit test: substance and reaction suggestions put the group's own first, match word prefixes ignoring case and accents, and de-duplicate.
- [ ] Component test: focusing an empty field shows no list; typing one letter shows filtered suggestions; picking one fills the field; free text still saves.

## Slice 36: Medication names suggest as you type (B-673)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/medications.md · Tests: component, unit

**Problem.** `components/medications/NameField.tsx` (MedicationForm and the Dose sheet's quick add in `QuickAddFields.tsx`) shows only "Used before" chips, with no curated list.

**Build.** First generalise the matcher in `lib/profiles/conditionSuggestions.ts` into a shared one (keep conditions' behaviour and tests) for slices 35 and 36. Then `NameField` uses the ComboBox `opensOn="typing"` option: the group's names first, then a bundled curated list of common medications (offline, no dependency), replacing the chips. Keep the non-blocking allergy-match warning on the typed or picked name. Look-alike names are a real risk (hydroxyzine, hydralazine): a pick shows the full name, never autofills on a partial match, and fills only the name, never a dose or strength.

**Acceptance criteria.**

- [ ] Unit test: the shared matcher keeps condition suggestions as before, and medication suggestions put the group's names first.
- [ ] Component test: no list on focus; one letter shows filtered names; picking fills only the name; typing a partial name never autofills.
- [ ] Component test: the allergy warning still shows for a matching name, in the form and the Dose sheet's quick add.

## Slice 37: Members show email confirmation status (B-679)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/care-groups.md, docs/domain/api.md, docs/domain/profiles.md · Tests: integration, component

**Problem.** Owners and admins can't see whether an invited member has confirmed their email.

**Build.** A manager-only oRPC read (in the care-groups area of `packages/api/`, RBAC in SQL through the model) returns, per member, `emailVerified` and, only if it comes from existing session rows with no migration or sign-in hook, the latest session time. Never the email. Don't add these to the synced member row. `settings/members/MemberItem.tsx` shows "Email not confirmed" (or confirmed) to owners and admins only, online only; offline shows nothing. Last sign-in shows nothing (not "never") when no session remains; leave it out entirely if it isn't easy.

**Acceptance criteria.**

- [ ] Integration test: an owner or admin gets the statuses for the group's members; a member or viewer is refused; no email is returned.
- [ ] Component test: an owner sees the status on an unconfirmed member's card; a member sees none; offline shows none.

## Slice 38: The phone bottom bar hides while the keyboard is open (B-664)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/app-shell.md · Tests: component

**Problem.** Focusing a text field on a phone lifts the fixed tab bar (`routes/app/layout/SectionNav.tsx`) above the keyboard, covering content.

**Build.** A small hook (in `lib/app-shell/`) that says the on-screen keyboard is open: a text-entry element has focus on a coarse pointer and `visualViewport` height has shrunk well below the layout height (fall back to focus alone where `visualViewport` is missing). `SectionNav` hides (off-screen, `aria-hidden`/`inert`) while it's open and returns on close. Desktop is unchanged. Name the iPhone, Android and Capacitor checks as hand tests.

**Acceptance criteria.**

- [ ] Unit or component test: the hook reports open for a focused input with a shrunk viewport, and closed after blur or the viewport restores.
- [ ] Component test: the bar is hidden while it's open and shown again after.

## Slice 39: Planner todo rows match the event cards (B-636)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/todos.md · Tests: component

**Problem.** Event cards moved the time above the title (B-592); `routes/app/groups/planner/PlannerTodoRow.tsx` keeps the old time column, so the list aligns two ways.

**Build.** Lay todo rows out like `UpcomingRow.tsx`: due time above the title, the same left edge and spacing, the owner pill and actions where event cards put them. Keep the checkbox and its behaviour.

**Acceptance criteria.**

- [ ] Component test: a todo row's due time renders above its title, not in a side column, and the checkbox still completes it.

## Slice 40: Quick entry tips panel on the first focuses (B-621)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/assistant.md · Tests: component

**Problem.** Quick entry looks like a plain box; users don't learn it does more.

**Build.** In the shared `components/quick-entry/QuickEntryBox.tsx` (timeline and Easy mode), a panel below the box on a user's first 3 real focuses, while it's focused: "Why don't you try", then the four examples (bp 130/85 hr 72; gave metformin; pain 4 left knee; appt Dr Lee Friday 2pm, one shared list with `quickEntryCopy.ts`), then only two shorthands, n: for a note and e: for an event, and that commas log several at once. A labelled kit IconButton X ends it for good. Pressing the panel or the X must not blur the box first; focus on the X counts as in the box. It goes on blur, stays while typing, and gives way to a preview card or name completions (never covers them or the Suggestions popover). Count only real user focuses (not autofocus, the refocus after Save, closing a sheet or returning from Suggestions). Store the count and the dismissal per user per device in localStorage with try/catch, cleared with the other per-user keys at sign-out; if storage fails, show nothing. It floats, pushing nothing; at phone width it fits or scrolls inside itself; the kit's existing overlay fade, none under reduced motion. Screen readers don't hear it twice with the box's description. In Easy mode, check it against the dictation hint.

**Acceptance criteria.**

- [ ] Component test: the panel shows on the first three focuses and not the fourth; the X hides it for good; it hides on blur.
- [ ] Component test: autofocus and the refocus after Save don't count; storage throwing shows nothing.
- [ ] Component test: name completions or a preview card replace it; clicking the X keeps focus in the box.

## Slice 41: The quick entry result card is a button that adds it (B-676)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/assistant.md · Tests: component

**Problem.** The suggested result card (`components/quick-entry/QuickEntryCard.tsx`) can't be clicked; only Enter adds it.

**Build.** Make the card's main reading (icon, kind, when, title, detail) a native button that does exactly what Enter does (with several cards, that's Save all, matching Enter), styled as the primary choice beside the "Make it a note" and alternative chips (which only switch the reading), with hover, focus and an accessible name saying what it adds. Don't wrap the whole card: Remove, Edit and the chips stay separate, unnested buttons. Disabled when `canSave` is false (blocked card or busy save). Enter behaviour is unchanged; the Matching names list is out of scope.

**Acceptance criteria.**

- [ ] Component test: clicking the main reading saves the entry as Enter does, and its accessible name names what it adds.
- [ ] Component test: a blocked card's button is disabled; Remove, Edit and the chips are not inside it and still work.

## Slice 42: Quick entry "new med" and "new provider" open the Add sheet filled in (B-762)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/assistant.md, docs/domain/medications.md, docs/domain/providers.md · Tests: unit, component

**Blocked by:** slice 41 (the same card).

**Problem.** There's no way to start a new medication or provider from quick entry.

**Build.** Vocabulary rows ("new med", "started", "add medication", "new provider", "add provider") plus parser test rows make a medication or provider card. Its Save opens the existing Add medication or Add provider sheet prefilled (name, strength, form, directions; provider name, specialty or practice, phone, address); the sheet saves as today. The new-item words win over the loose match to an existing medication ("new med lisinopril" isn't the current Lisinopril 5 mg). Writer roles only. No new assistant action, no server or connector change.

**Acceptance criteria.**

- [ ] Unit test: "new med lisinopril 10 mg tablet" parses to a new-medication card with name, strength and form, not the existing medication; "add provider Dr Kim cardiology 555-0100" to a provider card.
- [ ] Component test: Save on each opens its Add sheet with the fields filled in; a viewer gets no such card.

## Slice 43: List tool buttons and entry filter links show hover (B-617)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md, docs/domain/timeline.md · Tests: component

**Problem.** Timeline's search, filter and view buttons and every list's Filter show no hover; the kind and author filter links on entries have no button feel.

**Build.** Likely cause: `CIRCLE` in `components/ui/styles.ts` sets `bg-base-100`/`border-base-300`, which beat daisyUI's layered btn hover. Fix it once in the shared style: outlined circle at rest, visible hover and press at the kit's 120 ms, none under reduced motion, light and dark. Check every `FilterMenu` (Providers, Planner, Medications, Todos) and unselected `chipClass` chips. Move Timeline's hand-written Filter button (`TimelineFilters.tsx`) to the kit's IconButton, keeping its count badge. Give `KindFilterLink` and `AuthorFilterLink` (`components/entry/KindIcon.tsx`) the kit's button feel in every form (type icon, initials circle, name link) while staying real links, keeping accent colours and the row's stretched-link layering (z-10).

**Acceptance criteria.**

- [ ] Component test: a circle tool button's background changes on hover (computed style differs from rest) in light and dark.
- [ ] Component test: Timeline's Filter is the kit IconButton and keeps its count badge.
- [ ] Component test: a kind filter link on a row filters the timeline without opening the entry, and has the transition class.

## Slice 44: Timeline symptom filter's empty state names the chosen types (B-756)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md · Tests: component

**Problem.** With `?symptom=` chosen and nothing matching, the timeline says "No symptoms on the timeline yet.", as if the group had none.

**Build.** When a symptom filter is set, the empty state names the chosen symptom types ("No pain or nausea on the timeline yet.", wording to match the other filtered empty states) with a way to clear the filter. The unfiltered empty state is unchanged.

**Acceptance criteria.**

- [ ] Component test: with a symptom filter and no matches, the empty state names the chosen types and offers clearing it; without one, the old text shows.

## Slice 45: The event time picker's calendar sits inside its panel (B-691)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md, docs/domain/appointments.md · Tests: component

**Problem.** In `routes/app/groups/entry/EntryTimeChip.tsx`'s w-72 popover, `components/ui/date/DateTimeField.tsx` opens its calendar as a second, nested popover, wider than the panel and spilling past it.

**Build.** An explicit prop (or context) on `DateTimeField` renders the calendar inline below the field when it's inside another popover; fields in sheets and forms keep their own popover. The calendar fits the panel's content width with day cells as close to 44 px as the width allows. Keep `calendarOpen` on arrival (Add event's pickDay), the first picked day starting at 9:00, the calendar toggle, Esc closing the calendar before the panel, and a tap in the calendar not counting as outside. With Starts and Ends, one calendar open at a time. The taller panel stays on screen at phone width and short heights, scrolling inside, with Done reachable.

**Acceptance criteria.**

- [ ] Component test: inside the entry time chip, the calendar renders within the panel's bounds (no second popover); in a form, it still opens its own popover.
- [ ] Component test: Esc closes the calendar first, then the panel; opening Ends' calendar closes Starts'.
- [ ] The existing DateTimeField and entry time chip tests are updated and pass.

## Slice 46: A new event's first day pick moves focus to the title (B-692)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/appointments.md · Tests: component

**Blocked by:** slice 45 (the same popover).

**Problem.** After picking a date on a new event, it isn't clear that a title saves it.

**Build.** Only on the first day pick of a pickDay draft (`useLiveEntry.ts`, `EntryTimeChip.tsx`): close the calendar and time popover, commit the schedule, and focus the title input, overriding the popover's focus return; focus within the tap's gesture where possible (iOS keyboard). Later openings, and typing in the date field, behave as now. On an unsaved new event the title placeholder reads "Enter a title to save"; its accessible name stays Title; saved unnamed events keep theirs. Suggested title chips still save on tap.

**Acceptance criteria.**

- [ ] Component test: on Add event, picking a day closes the popover and focuses the title, whose placeholder is "Enter a title to save".
- [ ] Component test: reopening the time chip and picking another day keeps focus in the popover; a saved event's placeholder is unchanged.

## Slice 47: Scrolling after a jump to a day stays where you scroll (B-736)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md · Tests: component

**Problem.** After jumping to a day (`?day=`), scrolling always pulls back to that day.

**Build.** Find why the jump re-applies (likely the `?day=` effect re-running on paging or a re-render) and make the jump happen once per navigation: the scroll to the day runs once, then the user's scroll wins as rows load above and below. Keep `?day=` as a shareable deep link (slice 48 uses it) and Back to today (`BackToToday.tsx`). If the cleanest fix is to drop the query after the jump with `replace`, make sure Back and a reload still behave.

**Acceptance criteria.**

- [ ] Component test: after a jump to a day, scrolling away and loading more rows doesn't scroll back to that day.
- [ ] Component test: a direct load with `?day=` still lands on that day.

## Slice 48: A copy-link button on timeline day headers and entries (B-737)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md, docs/domain/app-shell.md · Tests: component

**Blocked by:** slice 47.

**Problem.** There's no easy way to send someone a link to a day or an entry on the timeline.

**Build.** A small kit IconButton with a link icon and an accessible name ("Copy link to <day>", "Copy link to <entry>") on each day header (`DayHeader.tsx`) and in each entry's actions (where the row's other actions are; never inside its stretched link). It copies an absolute URL built with `appUrls` (the day: the timeline `?day=` link; an entry: its page) to the clipboard and confirms inline ("Link copied", announced politely); if the clipboard fails, it shows the link to copy. Opening the link must not stop scrolling later (slice 47).

**Acceptance criteria.**

- [ ] Component test: the day header's button copies that day's absolute link and announces it; an entry's copies the entry's link.
- [ ] Component test: a clipboard failure shows the link instead.

## Wave 6 (written 2026-11-24 by the orchestrator, from the triaged fixes-ui items)

Every slice: no migration, no dependency. Only worker-watch (tooling) runs beside us, so no app hot files are taken; dose-accuracy is done, so the medication items it held are open. Where a backlog note says "check on a phone" or "check by eye", name it in the hand-off as a hand test; the agent can't do it. Decided by skeptics, the user may veto (asks a199–a201): B-698's Log opens the Dose sheet; B-700 follows Schedule's Given all rule and its card opens nothing; B-680 builds from its scope notes. Chains: 54→55, 53+55→56, 57→58. Held to later waves: B-684 and B-695 (app-wide sweeps, each a wave of its own, after this one's medication and form changes), B-693, B-697 (toast system B-669), B-694 (never unattended), B-325 (Capacitor).

## Slice 49: Connectors say Event, not appointment (B-583)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/connectors.md, docs/domain/appointments.md · Tests: integration

**Problem.** The app says Event everywhere (B-537), but the connector tools still say appointment.

**Build.** The user's call (2026-11-23, B-583's notes): rename `prepare_for_appointment` (`packages/api/src/connectors/prompts.ts`) to `prepare_for_event` and the `kind: "appointment"` output (`tools/upcoming.ts`, and any other tool output) to `kind: "event"`, with **no alias** for the old names. Tool and prompt text (`prompts.ts`, `upcoming.ts`, `listTimeline.ts`, `writes.ts`, `protocol.ts`) say Event and still understand both words where the assistant reads them ("events (appointments)"). **Leave the consent text in `packages/data/src/db/schema/connectors/connectorRules.ts` exactly as it is** (it lists "appointments"): changing consent needs a version bump and is the user's call; say in the hand-off that it was left and quote the line. Update the connector tests and `docs/domain/connectors.md` is the orchestrator's (say what changed).

**Acceptance criteria.**

- [ ] Integration test: the prompts list names `prepare_for_event` and not `prepare_for_appointment`.
- [ ] Integration test: an upcoming event comes back with `kind: "event"`.
- [ ] The consent text and its version are unchanged.

## Slice 50: Motion tuning: Today card slides, sheets fade, overlays at 240 ms (B-613)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md, docs/domain/timeline.md · Tests: component

**Problem.** The Timeline Today card's rows pop open while its chevron turns, sheets slide and fade, and overlay timings differ (menus and popovers 120 ms, others 180 ms).

**Build.** As B-613's notes say: (1) `TodayCard.tsx` wraps its rows in the kit's `Collapse`, matching `DaySummaryLine` (same slide, duration and Chevron); `aria-controls` points at the collapsing region, closed rows leave the tab order, and the collapsed summary line doesn't jump. (2) Sheets only fade, in and out (drop the 1.5rem panel slide). (3) 240 ms for sheets, menus, popovers, native dialogs and toasts; button, row and hover feedback stays 120 ms. Reduced motion stays instant. Update the timings pinned in `sheetExit.browser.test.tsx` (and `overlayMotion.browser.test.tsx` if it pins them), the motion notes in `app.css` and the `/dev/ui` motion section; `docs/domain/components.md` is the orchestrator's (say what changed). Hand tests: the Today card and a day summary side by side; a toast by eye.

**Acceptance criteria.**

- [ ] Component test: the Today card's rows collapse through `Collapse`, closed rows aren't focusable, and `aria-controls` names the region.
- [ ] Component test: a sheet's panel has no translate in or out, and overlays use 240 ms (reduced motion: none).

## Slice 51: A live note opens full screen (B-765)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/live-notes.md · Tests: component

**Problem.** A live note can only be edited inside its entry page, which is cramped for a long note.

**Build.** A kit IconButton (expand icon, "Open full screen" / "Exit full screen") on the live note editor (`components/notes/LiveNotesEditor.tsx`, where the entry page shows it) that shows the same editor instance full screen over the page (a native `<dialog>` with `showModal`, or the kit's full-height sheet if one fits better: read ui-kit first), keeping the Yjs document, cursor, mentions and editor avatars; Escape and the button return to the page with the text intact. No new route and no data change. Works offline. On a phone it fills the screen above the keyboard.

**Acceptance criteria.**

- [ ] Component test: the button opens the note full screen with the same content, typing there shows on return, and Escape closes it with focus back on the button.
- [ ] Component test: viewers who can't edit can still open it full screen to read.

## Slice 52: Header navigation works after a long idle tab and a deploy (B-735)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/app-shell.md, docs/domain/sync.md · Tests: unit

**Problem.** After a tab sat idle through a staging deploy, clicking the main header nav did nothing until a reload.

**Build.** Find the cause first; the likely one is a stale client: the new deploy removed the old hashed route chunks, so React Router's lazy route import fails (`vite:preloadError` or a failed dynamic import) and navigation silently stops. Check how `serviceWorkerRegister.ts`, `useUpdateNotice.ts` and `UpdateNotice.tsx` handle a new build, and what happens on a failed chunk load. Fix it so a failed route chunk load after a deploy reloads to the target URL once (guarded so it can't loop: a session-storage marker or similar), and never on the native build where chunks are bundled. If the cause turns out to be something else, fix that and say what you found. Hand test (name it): leave a tab open across a deploy, then click the nav.

**Acceptance criteria.**

- [ ] Unit test: a chunk-load failure on navigation triggers one reload to the target URL; a second failure within the guard doesn't loop.
- [ ] Unit test: the native target doesn't reload.

## Slice 53: Med times always sort by time; Move up and Move down go (B-701)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/medications.md, docs/domain/data-layer.md · Tests: integration, component

**Problem.** The manual pass order can list Evening above Morning on the Passes tab, quick entry, the print sheet and schedule summaries, while due times don't change.

**Build.** As B-701's note says: always order passes by time, then name. Change `sortPasses` (`packages/data/src/db/schema/medications/medicationPass.ts`), `passesQuery`'s ORDER BY (`medicationPasses.sync.ts`), the model's sort (`medicationPassModel.ts`) and `duePasses`' tie-break; remove the move intent, `movePass`, its menu items in `PassList.tsx` and their tests. **No migration**: keep the `sort_order` column and keep writing a valid value on create. Existing custom orders simply stop applying.

**Acceptance criteria.**

- [ ] Unit or integration test: passes with sort orders against their times come back by time, then name, from the model and the device query.
- [ ] Component test: the Passes tab menu has no Move up or Move down.

## Slice 54: A double dose is highlighted on the medication and Today screens (B-606)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/medications.md · Tests: component

**Problem.** When a medication has been given twice for one dose (an extra dose, defined by dose-accuracy's B-297), nothing on screen calls it out before the next dose.

**Build.** The user's call (2026-11-23, B-606): in-app only; no notification, email or push. Read how dose-accuracy defines an extra dose (`dueDoses.ts`, `duePasses.ts`, `medications.sync.ts`, `docs/domain/medications.md`) and use that, not a new rule. Where a medication's dose for a slot (or an as-needed day past its maximum) has an extra dose, show a warning-toned badge and plain text ("Given twice: 8:00 and 8:20") on the Schedule tab's Today rows and pass cards, and on the medication's page, with the warning color meeting contrast in light and dark and the text readable without color. Viewers see it too. Don't change how doses are logged.

**Acceptance criteria.**

- [ ] Component test: a slot with an extra dose shows the double-dose warning with both times on Today and on the medication page.
- [ ] Component test: a normal single dose shows no warning.

## Slice 55: One medication card for Schedule and the Medications list (B-698)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md, docs/domain/medications.md · Tests: component

**Blocked by:** slice 54 (same rows).

**Problem.** Three separate rows (`MedicationListItem` on the list, `DoseSlotRow` and `AsNeededRow` on Schedule) look and behave differently, and on Schedule only the name opens the medication.

**Build.** One shared card in `components/medications/`, used by all three: the whole card opens the medication (the stretched-link pattern: `ui/ListRow` `to` plus trailing actions at `z-10`), so Given, Log and the menu never open the page. Keep every safety behaviour: AsNeededRow's over-maximum confirm, Skipped/Refused through `MarkDoseDialog`, `canWrite` gating, inline errors, and slice 54's double-dose warning. **Decided (a199):** on the list tab, Log on a scheduled medication opens the Dose sheet; an as-needed one logs as today (with its confirm); stopped medications show no Log. Viewers see no logging controls. The logging toast waits for B-697; the wording stays "pass" until B-695.

**Acceptance criteria.**

- [ ] Component test: clicking the card body opens the medication; Given, Log and the menu don't.
- [ ] Component test: on the list tab, Log on a scheduled medication opens the Dose sheet; a stopped one has no Log; a viewer sees none.
- [ ] Component test: the as-needed over-maximum confirm still shows.

## Slice 56: Quick log a med time from the Passes tab (B-700)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/medications.md · Tests: component

**Blocked by:** slices 53 and 55.

**Problem.** The Passes tab (`medications/passes/PassList.tsx`) only lists each pass; logging it means going to Schedule.

**Build.** Each pass card matches slice 55's card style and shows today's state from `useDueDoses`'s `DuePass`. **Decided (a200):** writers get Given all whenever any open medication in it is unlogged today (Schedule's `PassCard` rule: no due-time gate), reusing `usePassLog.givenAll` and `PassUndoStatus` scoped by place, then Undo; a done pass shows its state instead. The card opens nothing; the management menu (Edit, Delete) stays for writers. Viewers see no log action.

**Acceptance criteria.**

- [ ] Component test: a writer's Given all on the Passes tab logs every open medication in that pass and offers Undo there.
- [ ] Component test: a done pass shows its state; a viewer sees no Given all.

## Slice 57: One search and filter bar on every list page (B-680)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md, docs/domain/todos.md, docs/domain/search.md · Tests: component

**Problem.** List pages keep their search and filter controls in different places and styles (`MedicationFilters.tsx`, `DirectoryFilters.tsx`, `PlannerHeader.tsx`'s FilterMenu on Upcoming only, `todos/TodoFilters.tsx`), and the Planner's Past tab has none.

**Build.** **Decided (a201), scope exactly as B-680's notes:** only the search box and filters. One shared bar (built on `ui/FilterMenu.tsx` and `filterModel.ts`) that the medications, providers, Planner and Todos lists use, looking and sitting the same; the timeline keeps its own controls; care periods stays as is; no change to headers, tabs or cards. On the Planner the bar sits below the tabs and acts only on the open tab, each tab supplying its own filter sections; Past gets at least an author filter, and all three tabs get the quick text input. Past is paged (`loadPast`): its text filter runs in the local SQL query, not only over the loaded page. Match with `foldSearchText` (case and accents), offline; a filtered empty state names the filter. Typed text doesn't carry across tabs. Easy-roles Planner stays without filters. Placeholder: "Type to search". Hand test: on a phone the row doesn't crowd the tabs.

**Acceptance criteria.**

- [ ] Component test: the same bar renders on medications, providers, Planner and Todos.
- [ ] Component test: Past's text filter finds an entry older than the loaded page, and its author filter works.
- [ ] Component test: switching Planner tabs clears the text; an empty filtered result shows the filtered empty state.

## Slice 58: The timeline search reads "Type to search" (B-748)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md · Tests: component

**Blocked by:** slice 57 (same wording).

**Problem.** The timeline's search placeholder (and its bar's label) don't match the list pages' "Type to search".

**Build.** Set the timeline search input's placeholder to "Type to search", keeping its accessible name (a label, not the placeholder). Update tests that find it by the old placeholder.

**Acceptance criteria.**

- [ ] Component test: the timeline search shows "Type to search" and keeps its accessible name.

## Wave 7 (written 2026-11-24 by the orchestrator, from the triaged fixes-ui items)

Every slice: no migration, no dependency. Only self-recovery (tooling) runs beside us; calendars-3 (held) names `lib/app-shell/serviceWorker`, but it isn't running. The user wants B-777 in this wave. The three slices touch separate files and run at once. Held to later waves: B-684 and B-695 (app-wide sweeps, a wave each), B-693, B-697 (toast system B-669), B-694 (the user approves each form live), B-325 (Capacitor).

## Slice 59: Offline /app shows the app, not a blank screen (B-777)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/app-shell.md, docs/domain/sync.md, docs/domain/security-headers.md · Tests: unit, browser

**Problem.** When the connection drops, the browser and the installed PWA show only a blank screen. Offline is a hard requirement. The service worker exists (`lib/app-shell/serviceWorker*.ts`, bundled to `/sw.js` by `scripts/build/service-worker.mjs`), so something on the offline `/app` path fails.

**Build.** Find the cause first, on a production web build (`pnpm build`, then serve it; the worker is web production only): load `/app` and a group screen online, go offline (Playwright `context.setOffline(true)`), then reload and navigate. Candidates from B-777's notes: the shell document isn't cached or isn't served for that URL, a route chunk or asset is missing from the precache, a request the page needs at boot (session, `/rpc`, PowerSync) throws instead of falling back, or the cached shell's CSP blocks something. Fix the cause where it lives (the worker, its routes or caches, the build script, or the boot path); a failure that must stay an error shows a readable offline message, never a blank page. Write the cause and the fix in the hand-off, plus what `docs/domain/app-shell.md` should say (the orchestrator's). Hand test: the installed PWA on a phone, airplane mode, cold start.

**Acceptance criteria.**

- [ ] Unit test (`serviceWorkerRoutes.test.ts`, `serviceWorkerCaches.test.ts` or `scripts/build/service-worker.test.mjs`, whichever holds the cause) pins the fix.
- [ ] Browser check (`scripts/browser-checks/layout-offline.spec.mjs` or a new spec beside it) on a production build: signed in, a group's timeline loaded once, then offline: a reload of that page and a navigation to another `/app` screen render the app (the header and the local data), not a blank page.

## Slice 60: Medications list Log closes back onto the list (B-783)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/medications.md · Tests: component

**Problem.** On the Medications list, Log on a scheduled medication opens the Dose sheet over the timeline (`appUrls.newDose`, `MedicationListItem.tsx`), so closing or saving it lands on the timeline instead of the list.

**Build.** Log from the list opens the Dose sheet over the Medications list, and closing or saving returns to the list, as Schedule's Log does (follow whichever pattern Schedule or the medication page uses; don't add a new route if a return target on the existing one does it). The timeline's own Dose sheet keeps its behaviour.

**Acceptance criteria.**

- [ ] Component test (`medicationList.browser.test.tsx`): Log on a scheduled medication opens the Dose sheet, and closing it leaves the Medications list showing.
- [ ] Component test: saving a dose from it returns to the list too.

## Slice 61: Passes tab cards warn of a double dose (B-784)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/medications.md · Tests: component

**Problem.** Today and the medication page call out a double dose (`ExtraDoseWarning`, B-606), but the Passes tab's cards don't.

**Build.** The Passes tab cards (`routes/app/groups/medications/passes/PassList.tsx` and the card it uses) show `ExtraDoseWarning` for a slot given twice today, with the same text and badge as Today. Viewers see it too; a single dose shows nothing.

**Acceptance criteria.**

- [ ] Component test (`passes.browser.test.tsx`, or `doubleDose.browser.test.tsx` if it covers the tabs): a pass with a medication given twice shows the double-dose badge and text; a single dose shows none.

## Wave 8 (written 2026-11-24 by the orchestrator, from the triaged fixes-ui items)

Every slice: no migration, no dependency. No other PRD is running. B-788 plus the Med times rename (B-695), split in three by area so each stays under about 12 files; the four slices touch separate files and run at once. B-695 changes visible text only: keep code names, the `medication_pass` table, stored data, the `/passes` URL and the `give_pass` connector tool name; sweep strings by hand (about 670 matches, most identifiers), never find-and-replace. A single slot goes by its name (Morning, Evening); the generic singular is "med time", the plural "Med times" in titles and the tab. Words quick entry already accepts keep working. Held to later waves: B-684 (required-field asterisks, a wave), B-693, B-697 (toast system B-669), B-694 (the user approves each form live), B-325 (Capacitor).

## Slice 62: Offline loads of / and /sign-in get a fallback page (B-788)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/app-shell.md, docs/domain/security-headers.md, docs/domain/marketing.md · Tests: unit, browser

**Problem.** Offline, a direct load of `/` or `/sign-in` shows the browser's own offline page. `/app` works offline since slice 59 (B-777); in-app redirects to sign-in are client-side and fine.

**Build.** The service worker (`lib/app-shell/serviceWorker*.ts`, bundled by `scripts/build/service-worker.mjs`) answers a failed navigation outside `/app` with a small precached offline page: Caretook's name, "You're offline", a line that the app works offline once you've signed in on this device, and a link to `/app`. It is static, styled inline or with the app CSS already precached, passes the CSP (docs/domain/security-headers.md), and never replaces an online answer (network first; the fallback only when the network fails). Don't cache marketing pages themselves.

**Acceptance criteria.**

- [ ] Unit test (`serviceWorkerRoutes.test.ts` or `serviceWorkerCaches.test.ts`): a navigation to `/` or `/sign-in` that fails gets the offline page; one that succeeds gets the network's answer; `/app` navigations keep the shell as before.
- [ ] Browser check (`scripts/browser-checks/layout-offline.spec.mjs`) on a production build: after one online visit, offline loads of `/` and `/sign-in` show the offline page with its `/app` link.

## Slice 63: Med times on the Medications screens (B-695, part 1)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/medications.md · Tests: component

**Problem.** "Pass" is nursing jargon; family caretakers can read it as skipping a dose. The user chose "Med times" (see the wave note).

**Build.** Visible text and aria labels only, in: `routes/app/groups/medications/**` (the Passes tab becomes Med times, PassForm, PassList, ScheduleFields, TodaySection, MedicationForm, MedicationList, the + menu's "Add a med time" in `useAddMenu.ts`, the print and weekly print sheets), `routes/app/groups/medication/**` (MedicationDetails, MedicationHistory), `components/medications/**` (PassCard, DoseSlotRow, ExtraDoseWarning), and the refusal messages in `lib/medications/medicationPasses.sync.ts` and `medications.sync.ts`. Update these files' component tests. Leave the timeline, Today, search, quick entry and connectors to slices 64 and 65. In the hand-off, list every string changed.

**Acceptance criteria.**

- [ ] Component tests (the medications and passes `*.browser.test.tsx` beside these files): the tab, page title, + menu item and form read Med times / med time; no visible "pass" left on those screens.
- [ ] `grep -rniE "['\">][^'\"<]*\bpass(es)?\b"` over these folders finds only identifiers, URLs and comments.

## Slice 64: Med times on the timeline, Today and search (B-695, part 2)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/medications.md, docs/domain/timeline.md · Tests: component

**Problem.** As slice 63, for the timeline side.

**Build.** Visible text and aria labels only, in `routes/app/groups/timeline/**` (EasyNow, EasyTimeline, TodayMedicationsRow, PassLogItem, `pass/PassLogForm.tsx`, `new-dose/`, dayItems, useTodayCard, useMedicationStrip), `lib/medications/medicationStrip.ts`, `dueDoses.sync.ts`, `passLogs.ts`, `lib/timeline/timelineNewer.ts`, and `routes/app/groups/search/**` (ResultItems, SearchResults, EasyResultSheet). Leave the Medications screens (slice 63) and quick entry and connectors (slice 65). Update these files' component tests; a browser check under `scripts/browser-checks/` that asserts the old words gets its text updated. In the hand-off, list every string changed.

**Acceptance criteria.**

- [ ] Component tests beside these files: the Today card, a logged slot on the timeline and its log form, and a search result read med time / the slot's name; no visible "pass".
- [ ] The same grep as slice 63 over these files finds only identifiers, URLs and comments.

## Slice 65: Med times in quick entry and connectors; the docs (B-695, part 3)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md, docs/domain/connectors.md, docs/domain/medications.md · Tests: unit, component

**Problem.** As slice 63, for quick entry and the connector text.

**Build.** Visible text only in `components/quick-entry/**` (for example "Suggestions, a pass is due", "That pass is gone") and `lib/assistant/quickEntry.sync.ts`, `quickEntryCompletion.ts`; quick entry keeps accepting every word it accepts today (pass, passes) and also accepts "med time". Connector tool descriptions and prompt text in `packages/api/src/connectors/**` say med time; the `give_pass` tool name and output keys stay. `docs/domain/medications.md` says the visible name is Med times (code keeps pass). In the hand-off, list every string changed.

**Acceptance criteria.**

- [ ] Unit test (quick entry parsing): "pass" and "med time" both still match a slot.
- [ ] Component tests beside the quick-entry files: the due suggestion and the gone message read med time.
- [ ] Connector tests that pin description text are updated; tool names unchanged.

## Wave 9 (written 2026-11-24 by the orchestrator, from the triaged fixes-ui items)

Every slice: no migration, no new dependency. No other PRD is running. B-669 (the shared toast system, moved into fixes-ui by the user 2026-11-24) is slice 66 alone; slices 67 and 68 are blocked by it and start once it is merged into prd/fixes-ui; they touch separate files and run at once. Read each item's backlog note (`pnpm backlog show B-<n>`). Held to later waves: B-684 (required-field asterisks, a wave of its own), B-694 (the user approves each form live), B-325 (Capacitor).

## Slice 66: Shared toast system on React Aria, behind ui/Toast (B-669)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md, docs/domain/app-shell.md · Tests: unit, component

**Problem.** `components/ui/Toast.tsx` is one fixed message per caller: two toasts overlap, there's no dismiss, no Undo, no timing. The user wants heavy use of toasts (B-693, B-697, onboarding-2's B-665 build on this).

**Build.** A shared toast queue inside `components/ui/` on react-aria-components 1.22.1's `UNSTABLE_ToastRegion`, `UNSTABLE_ToastList`, `UNSTABLE_Toast` and `UNSTABLE_ToastQueue` (already a dependency; nothing new). The `UNSTABLE_` names are imported only inside `ui/`; screens call our own API (for example `toast({ message, action?, undo?, timeout? })` returning an id, plus `dismissToast(id)`), exported from `ui/index.ts`. One region mounted once in the `/app` layout (`routes/app/layout/route.tsx`), above the tab bar (`--tab-bar-height`, none from `sm`) and above the on-screen keyboard (B-664 hides the bar while typing), print hidden. It needs: a queue so toasts never overlap (newest shown, the rest wait or stack, your choice, say which), an optional action, a dismiss button, Undo as an action, caller-set timeout (none for an action-only toast such as Reload), toasts surviving a route change, never taking focus from what the user is typing, the region a live region for screen readers, and fade motion on `--motion` under `prefers-reduced-motion: no-preference` (instant under reduce). daisyUI styling, as today's toast. Migrate `routes/app/layout/UpdateNotice.tsx` and `routes/app/groups/timeline/AddedMedicationToast.tsx` to it and drop the old one-off `Toast` if nothing else uses it (update `routes/dev/ui/sections/ToastSection.tsx` and `MotionSection.tsx`). If React Aria's toast falls short on a phone (above the bar, keyboard open), extend our own component rather than add a library, and say so in the hand-off. Add the usage rules to `docs/domain/components.md` (toasts for finished actions, Undo, background news, one-time nudges; not for errors to fix, medically important information, the only path to an action, or the only signal of unsynced changes; don't sweep inline `Message` uses) and the API to `docs/domain/ui-kit.md`.

**Acceptance criteria.**

- [ ] Component test (`ui/Toast.browser.test.tsx`): two toasts queued never overlap; dismiss removes one; an action runs once and closes it; a timeout closes it; a toast without a timeout stays; reduced motion shows and hides at once.
- [ ] Component test: a toast shown, then a route change, is still shown; focus stays in a text field while a toast appears.
- [ ] The update notice and the added-medication notice still work through the new API (their existing tests updated).
- [ ] `grep -rn "UNSTABLE_Toast" apps/web/app` finds only files under `components/ui/`.

## Slice 67: New events and notes: the first save shows a saved toast (B-693)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md, docs/domain/live-notes.md · Tests: component · Blocked by: slice 66

**The toast API (slice 66, merged e2f1d254).** `toast({ message, action?, undo?, timeout?, data? })` from `~/components/ui` returns an id; `dismissToast(id)`; default timeout 6 s (`timeout: null` stays), paused on hover or focus; one shown at a time, newest first. Messages are plain strings. In tests a toast is `getByRole("alertdialog", { name })` and its message `role="alert"`; `renderWithDevice` shows toasts, `renderInRouter` tests mount `<ToastRegion />` themselves; keep the pointer off the toast (hover pauses its timer); `clearToasts()` runs after each test.

**Problem.** A new event or note saves silently on its first save; the user wants a toast.

**Build.** In `routes/app/groups/entry/useLiveEntry.ts`'s `save()` (the one-off and repeating paths, each followed by a replace navigation from `entries/new` to `entries/:id`), show the slice 66 toast "Event saved" or "Note saved" by kind, once, only on a draft's first successful save, whatever triggered it (title, chip, notes, place, provider); never on later autosaves or a failed save. It's a local write: the wording must not imply it has synced, and it works offline. It goes through the shared queue so it survives the navigation, and it never takes focus or interrupts typing (a note's first save is usually its first typed text).

**Acceptance criteria.**

- [ ] Component test (beside the entry route's tests): a new event's first save shows "Event saved" once; a second change to it shows no toast; a new note's first typed text shows "Note saved" and focus stays in the editor.
- [ ] A failed first save shows no toast (its error stays inline).

## Slice 68: Medications Schedule: logging a dose shows a toast (B-697)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/medications.md · Tests: unit, component · Blocked by: slice 66

**The toast API (slice 66, merged e2f1d254).** `toast({ message, action?, undo?, timeout?, data? })` from `~/components/ui` returns an id; `dismissToast(id)`; default timeout 6 s (`timeout: null` stays), paused on hover or focus; one shown at a time, newest first. Messages are plain strings. In tests a toast is `getByRole("alertdialog", { name })` and its message `role="alert"`; `renderWithDevice` shows toasts, `renderInRouter` tests mount `<ToastRegion />` themselves; keep the pointer off the toast (hover pauses its timer); `clearToasts()` runs after each test.

**Problem.** Logging from the Medications Schedule tab shows no toast; only Given all shows an inline "Morning logged · Undo" line.

**Build.** Decided for the user (ask a211, the user can veto): every log from the Schedule tab gets a slice 66 toast with Undo for about 10 s (`UNDO_MS`), through the existing Undo path in `lib/medications/passUndo.ts` (`offerUndo`, `clearUndo`: it deletes exactly the doses it wrote). Wording: one dose Given "Tylenol logged · Undo"; Skipped and Refused "Tylenol marked skipped · Undo" / "Tylenol marked refused · Undo"; Given all "Morning logged · Undo". Cover each path that logs from this tab: the one-tap Given (`DoseSlotRow` via `usePassLog.logSlot`), Skipped and Refused (`MarkDoseDialog`), the as-needed Log (the Schedule route's clientAction and `TodaySection`), and Given all. On the Schedule tab the toast replaces the inline `PassUndoStatus` line (`TodaySection.tsx`), so it never shows both; the other screens' `PassUndoStatus` lines (timeline, Today, the Dose sheet, quick entry, the Med times tab) stay as they are. Toast only after the local write succeeds; errors stay inline. Mind dose-accuracy's landed Undo fixes (B-614, B-627): Undo goes through the same service path.

**Acceptance criteria.**

- [ ] Component test (`routes/app/groups/medications/today.browser.test.tsx` or beside it): a one-tap Given shows "<name> logged · Undo" and Undo removes that dose; Skipped and Refused show their toast; an as-needed Log shows its toast; Given all shows "Morning logged · Undo" as a toast and no inline line.
- [ ] A failed log shows no toast, its error inline.
- [ ] Unit test if `passUndo.ts` gains single-dose rounds.

## Wave 10 (written 2026-11-24 by the orchestrator; B-793 moved into fixes-ui on the user's word, via the backlog session)

Every slice: no migration, no new dependency. **Staging promotion is blocked until slice 69 lands**: start it first, at once, and land it as its own wave; the backlog session recuts the candidate after and wants a message when it lands in dev. Held: B-684 (asterisks, a wave of its own), B-694 (the user approves each form live), B-325 (Capacitor).

## Slice 69: Roundtrip's "add: shows on this device at once" fits its 2 s budget again (B-793)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/sync.md, docs/domain/timeline.md · Tests: browser

**Problem.** Staging candidate rc/20261125-0057 (ff861fe2, from dev 608754a5) braked in CI run 45522160639 (PR #175): `scripts/browser-checks/roundtrip.spec.mjs:249` (`localMs < 2000`) took 2007 ms, then 2069 ms on rerun, at load 5. The previous candidate (65529f69, run 45501768335) passed. Suspect: B-613 (87a6235c: overlays fade at 240 ms, not 120, and `useSheetExit` waits for the overlay too). Against it: `new/route.tsx`'s clientAction writes locally before `onDone` closes the sheet, so the row shouldn't wait for the exit. Not reproduced locally. Wave 9's toast region (slice 66) and the saved toast (slice 67) are also new in the /app layout.

**Build.** First measure, then fix. Find whether the app got slower or the step was already at its budget's edge: time `addSymptom`'s phases (submit, local write, sheet close, row visible) on 65529f69's app and on the current tip (a production build, as CI runs it), several runs each, and print `localMs` on pass too. If a change made the row appear later (for example the row waits behind the sheet's exit fade, or a toast or layout change delays the render), fix the app so the new row shows without waiting for the overlay animation. Only if the app's time is unchanged and the step was already at the edge, say so with the numbers and propose (don't just raise) a budget the user approves: never widen it on your own. In the hand-off, give the before and after timings.

**Acceptance criteria.**

- [ ] The hand-off has timings for 65529f69 and the tip, phase by phase, and names the cause.
- [ ] `roundtrip.spec.mjs` prints `localMs` whether it passes or fails.
- [ ] With the fix, roundtrip passes on a production build at least 5 times in a row, `localMs` well under 2000 ms (say the margin).

## Wave 11 (written 2026-11-24 by the orchestrator, from the triaged fixes-ui items)

Every slice: no migration, no new dependency. No other PRD is running. B-684 (required asterisks) split in three, as its backlog notes plan: slice 70 adds the shared `required` prop and asterisk in `ui/`; slices 71 and 72 (B-801, B-800) apply it to the forms and are blocked by slice 70 (start them once it is merged into prd/fixes-ui); they touch separate files and run at once. For every form, derive which fields are required from its Zod schema and service rules, never by guessing, including conditional ones (an Other care period needs a label). Still held: B-694 (the user approves each form live; it coordinates with these asterisks), B-325 (Capacitor).

## Slice 70: A required prop puts a colored asterisk on required fields (B-684)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md · Tests: component

**Problem.** The user wants a colored asterisk (`*`, the character, not an icon) after the label of each required field, and no "(optional)" labels. `ui/Field.tsx` has no `required` prop and no field marks itself required today.

**Build.** Add one `required` prop to `Field` and to the `ui/` controls that render their own label or legend (`ChoiceGroup`, `CheckField` where it can be required, `date/DateTimeField`, `ComboBox` if it renders a label), so the asterisk lives in one place: `*` after the label text, `aria-hidden`, in the theme's error color, meeting contrast in light and dark. The control gets `aria-required="true"`, not the native `required` attribute (so browser popups don't replace our inline errors), unless the form sets `noValidate`. Show it on the `/dev/ui` page (Field's section). Document the rule in docs/domain/ui-kit.md: required fields pass `required`, labels never say "(optional)", help text only saying "Optional" goes. Don't change any app form here (slices 71 and 72 do).

**Acceptance criteria.**

- [ ] Component test (`Field.browser.test.tsx`): a `required` field shows an `aria-hidden` `*` after its label and its control has `aria-required="true"` and no `required` attribute; without the prop, neither.
- [ ] Component test: the same for each group control given `required` (the legend gets the asterisk; the group or its inputs carry `aria-required`).
- [ ] The asterisk's color meets 4.5:1 contrast on the form background in light and dark (say the ratios in the hand-off).

## Slice 71: Medication, provider, profile and care period forms mark required fields (B-801)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md, docs/domain/medications.md, docs/domain/providers.md, docs/domain/profiles.md, docs/domain/care-periods.md · Tests: component

**Blocked by:** slice 70.

**Problem.** These forms label optional fields "(optional)" and mark nothing required.

**Build.** With slice 70's `required` prop, mark the required fields and drop "(optional)" from labels, and reword help text that only says "Optional" (keep any useful hint), in `routes/app/groups/medications/` (`MedicationForm`, `ScheduleFields`, `ConditionsField`, `ProviderPickerField`, `passes/PassForm`), `routes/app/groups/providers/ProviderForm`, `routes/app/groups/profile/` (`EmergencyForm`, `allergies/AllergyForm`, `conditions/ConditionForm`, `ConditionNameField`), `routes/app/groups/periods/` (`PeriodForm`, `PlacePickerField`), `components/medications/` (`NameField`, `MarkDoseDialog`, `MedicationStatusActions`) and `components/providers/` (`ProviderPickerField`, `ProvidersPickerField`; the picker label their callers pass) and `components/schedule/ScheduleFields`. Slice 70 made `DateTimeField` required only when given `required` (it was always `isRequired` before): pass it wherever a date or time is required in your files. Required fields come from each form's Zod schema and service rules; a conditionally required field shows the asterisk only while it is required. Update the tests that find these fields by their "(optional)" names. Stay out of the timeline, todo, entry, group, admin and marketing forms (slice 72).

**Acceptance criteria.**

- [ ] Component tests beside the forms: the medication, provider, allergy, condition, emergency and care period forms show the asterisk on exactly their required fields, and the care period label field gets it only for Other.
- [ ] No label in these files says "(optional)" (`grep` in the hand-off); existing tests pass with the new names.

## Slice 72: Timeline, todo, event and the remaining forms mark required fields (B-800)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md, docs/domain/timeline.md, docs/domain/todos.md, docs/domain/appointments.md · Tests: component

**Blocked by:** slice 70.

**Problem.** The rest of the app's forms label optional fields "(optional)" and mark nothing required.

**Build.** As slice 71, for `routes/app/groups/timeline/` (`EntryForm`, `DoseForm`, `FeelingFields`, `QuickAddFields`, `VitalField`, `pass/PassLogForm`), `routes/app/groups/todos/` (`TodoForm`, `TodoLinkFields`, `LinkPickerField`, `AssigneeField`), `routes/app/groups/entry/`, `components/entry/CancelEventDialog`, `components/repeat/SeriesEditSheet`, `components/groups/NewGroupFields`, the sign-in, account and join forms, `routes/admin/settings/SettingCard` and `routes/marketing/sections/PublicForm`, and `components/visitPrep/VisitPrepSheet`. Slice 70 made `DateTimeField` required only when given `required`: pass it wherever a date or time is required in your files (`EntryForm`, `DoseForm`, `PassLogForm`, `VisitPrepSheet`). Leave slice 71's files alone. Update the tests that find fields by "(optional)" names (`timelineEasyTiles`, `timelineQuickEntry`, `timelineQuickEntryTodos`, `todos`, `todoRepeat`, `periods` only where its fields are yours, `ui/sheetExit`).

**Acceptance criteria.**

- [ ] Component tests beside the forms: a new event, a note entry, a todo and a new group show the asterisk on exactly their required fields.
- [ ] No user-visible label or help text under `apps/web/app` says "(optional)" or only "Optional" once slices 71 and 72 are both in (`grep` in the hand-off, naming any code-only hits left); existing tests pass with the new names.

## Wave 12 (written 2026-11-25 by the orchestrator, from the triaged fixes-ui items)

Every slice: no migration, no new dependency. No other PRD is running. Slices 73 and 74 both mount in the `/app` layout (`routes/app/layout/`): 73 owns `SectionNav.tsx` and the tab bar's CSS in `app.css`, 74 adds its own component and only a mount line in `layout/route.tsx`; the orchestrator resolves any merge conflict. Slice 75 owns `root.tsx`'s `HydrateFallback` and the layout's loading state. Still held: B-694 (the user approves each form live), B-325 (Capacitor; slice 75 takes only its blank cold start).

## Slice 73: The phone tab bar is thinner and translucent, its current section a full-height pill (B-803)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/app-shell.md · Tests: component (browser)

**Problem.** The phone bottom tab bar (`nav[data-tab-bar]`, `routes/app/layout/SectionNav.tsx`, styles in `app.css`) is tall and opaque, and its current section is a small rounded button.

**Build.** Make the bar thinner vertically (keep 44 px touch targets and the iOS home-indicator inset, `env(safe-area-inset-bottom)`, from B-763), slightly translucent with a backdrop blur over the content behind it (a solid fallback where `backdrop-filter` isn't supported; text keeps 4.5:1 in light and dark). The current section shows as a horizontal oval with the bar's own radius, filling its slot's height, and moves to the new section with a short motion (transform, about 200 ms) that `prefers-reduced-motion` turns off. Keep B-664's hide-while-typing and the end-of-page clearance (`frame.browser.test.tsx`): if the bar's height changes, the page padding that clears it changes with it.

**Acceptance criteria.**

- [ ] Browser component test at 420: the bar is shorter than before, has a `backdrop-filter`, and the current section's indicator spans its slot's height; with reduced motion there is no transition.
- [ ] `frame.browser.test.tsx`, `tabBarKeyboard.browser.test.tsx` and `sectionNavPending.browser.test.tsx` pass (the end of a long page still clears the bar; a sheet is still over it).

## Slice 74: A clear banner while offline (B-804)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/app-shell.md, docs/domain/sync.md · Tests: component (browser)

**Problem.** Offline, only the header's small `SyncIndicator` says so; users miss it.

**Build.** An `OfflineBanner` in `routes/app/layout/` shown on every `/app` page while the device is offline, from the same connection state `SyncIndicator` reads (`lib/sync`), never a second source: "You're offline. Changes save on this device and sync when you reconnect." (`role="status"`, so it's announced once, not on every render). It isn't dismissable while offline and goes when the connection is back. It sits under the header, out of the content's way, and clear of the phone tab bar (slice 73) and open sheets; add only a mount line in `layout/route.tsx`. Easy mode keeps it too.

**Acceptance criteria.**

- [ ] Browser component test: offline shows the banner with its status role; back online hides it; at 420 it doesn't overlap the tab bar or the header.
- [ ] `SyncIndicator`'s existing tests pass unchanged.

## Slice 75: A loading screen instead of a blank page while the app starts (B-806)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/app-shell.md, docs/domain/sync.md · Tests: component (browser)

**Problem.** Starting the app, offline above all, shows a blank page: `root.tsx`'s `HydrateFallback` returns `null`, and the `/app` layout shows nothing while it opens the session and the local database (B-325 measured up to about 4 s).

**Build.** One `AppLoading` screen (the Caretook mark and "Loading…", in daisyUI's loading style, centred, theme-aware with no flash: it renders before the theme script settles, so use the `:root` tokens) returned by `root.tsx`'s `HydrateFallback` (the only one, AGENTS.md) and by the `/app` layout while it waits on the session or the local database. It comes up only after about 300 ms so a fast start doesn't flicker (reduced motion: no spinner animation). Offline it says nothing alarming: the B-804 banner (slice 74) tells the user they're offline once the app is up. Don't touch the safe-area half of B-325.

**Acceptance criteria.**

- [ ] Browser component test: `HydrateFallback` renders the loading screen (`role="status"`, "Loading"); the layout shows it while the database open is pending and the page once it resolves; under 300 ms nothing shows.
- [ ] `frame.browser.test.tsx` passes.

## Wave 13 (written 2026-11-25 by the orchestrator: the user's pre-call wave, only B-342, B-817, B-828)

Every slice: no migration and no new dependency. Land and remove the worktree within about 2 to 2.5 hours (before orchestration-split's wave 6).

## Slice 76: A dropped idle Postgres connection no longer crashes the function (B-342)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/data-layer.md, ops/runbook.md · Tests: unit

**Problem.** `packages/data/src/db/client.ts` creates a `pg.Pool` with no `error` listener, so an idle client dropped by Neon emits an unhandled `error` and crashes the serverless function. The pool's 10 clients with a 2 s connect wait (`config.ts`) time out under a burst of uploads.

**Build.** In `createPool`, attach `pool.on("error", …)` that logs the error (no secrets, no row data) and keeps the process alive. Raise the default `connectTimeoutMs` (for example to 10 s) so a burst queues instead of failing; keep both env overrides. `@vercel/functions` is only a dependency of `apps/web`: if `attachDatabasePool` fits, call it from the web server side (not from `packages/data`, which may not gain the dependency); otherwise skip it and say so in the hand-off.

**Acceptance criteria.**

- [ ] Unit test: the created pool has an `error` listener, and emitting `error` on it doesn't throw.
- [ ] Unit test: the default connect timeout is the new value and `DATABASE_CONNECT_TIMEOUT_MS` still overrides it.

## Slice 77: The phone tab bar is light in light mode; more glass in dark (B-817)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/app-shell.md · Tests: component (browser)

**Problem.** The phone bottom tab bar (`nav[data-tab-bar]`) is near-black in light mode (`--tab-bar-surface` in `apps/web/app/app.css`), and in dark mode its glass (`--tab-bar-glass`, 85% surface) isn't translucent enough.

**Build.** The user's call: in light mode a light, slightly translucent bar matching the page (a `base` surface, its content `base-content`, the current-section pill still clearly marked); dark mode keeps its surface but its glass mixes less of it (lower than 85%) where backdrop blur is supported, keeping 4.5:1 text contrast. Update the comment block above the tokens. Don't move the bar's position (the safe-area idea is not scheduled).

**Acceptance criteria.**

- [ ] Component test: in light theme the tab bar's computed background is light (not the neutral near-black), and its label text meets 4.5:1 against it.
- [ ] Component test: in dark theme the bar's glass is more translucent than before (its alpha below 0.85 where blur applies).

## Slice 78: Switching settings pages and submenus shows that the tap registered (B-828)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/app-shell.md · Tests: component (browser)

**Problem.** Moving between group settings pages (`routes/app/groups/settings/`) and other submenus (user settings `routes/app/settings/`, the group menu) sometimes takes a moment with no feedback, so it looks like nothing happened. The section tab bar already shows a pending state (`sectionNavPending.browser.test.tsx`); these links don't.

**Build.** Find the links that navigate without feedback (the settings index lists, the settings layouts' page links, the group menu's items) and give them an immediate pending state, reusing the pattern `SectionNav`/`TabNav` use with `useNavigation` (the tapped link marked pending with a small spinner, or a thin progress bar in the settings layout while `navigation.state !== "idle"`). No edits under `components/ui/` unless the shared pattern belongs there; say so in the hand-off if it does.

**Acceptance criteria.**

- [ ] Component test: tapping a group settings page link while its loader is pending shows the pending state at once, and it clears when the page renders.
- [ ] Component test: the same for a user settings page link.

## Wave 14 (written 2026-11-25 by the orchestrator, from the triaged fixes-ui items)

Every slice: no migration, no new dependency, no edits under `apps/web/test/` (orchestration-split-2 is running). Still held: B-694 (the user approves each form live) and B-325 (Capacitor). Slices 79–84 touch different files and run at once.

## Slice 79: Picking a care group on the no-group page shows it's loading (B-819)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/app-shell.md, docs/domain/care-groups.md · Tests: component (browser)

**Problem.** On the no-group page (`routes/app/home/route.tsx`), picking a care group gives no feedback while the group loads (the first load can be slow), and the buttons can be tapped again.

**Build.** The user is fine with either: show a loading state at once. Prefer marking the tapped choice pending (a small spinner and "Opening…" in it) and disabling the other choices while `useNavigation().state !== "idle"`, the way `SectionNav` shows its pending state (`sectionNavPending.browser.test.tsx`). If the route's own `brand/AppLoading` screen fits better, use it and say why in the hand-off. No data change.

**Acceptance criteria.**

- [ ] Component test: tapping a group marks that choice pending (accessible: `aria-busy` or its "Opening…" text) before the navigation finishes.
- [ ] Component test: while one is pending, the group choices can't start a second navigation.

## Slice 80: Quick entry tips use the group's own provider and medication (B-833)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/assistant.md · Tests: component (browser)

**Problem.** The quick entry tips' examples (`QUICK_ENTRY_EXAMPLES` in `components/quick-entry/quickEntryCopy.ts`) name a made-up "Dr Lee" and "metformin" even when the group has its own.

**Build.** The example "appt Dr Lee Friday 2pm" names one of the group's providers and "gave metformin" one of the group's medications (read from the local database, the way the quick entry screens already read them), each falling back to the fictional default when the group has none. Say "event", not "appt" (B-537: "Event" app-wide); keep the example something the parser understands. The box's accessible description (`QUICK_ENTRY_RULES`) reads the same lines. `QuickEntryTips.tsx` takes the names as props or reads them itself, whichever matches its callers.

**Acceptance criteria.**

- [ ] Component test (`timelineQuickEntryTips.browser.test.tsx`): with a group provider and medication, the tips name them; with none, the fictional defaults show.
- [ ] Component test: the tips say "event", not "appt".
- [ ] Unit or component test: each example still parses as the kind it shows.

## Slice 81: Members invite cards fit a phone (B-843)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/care-groups.md · Tests: component (browser)

**Problem.** In group settings Members, on a phone: the invite links card (`routes/app/groups/settings/members/InviteLinks.tsx`) squeezes its details to one word per line ("Used / 1 / of / 10 / times …") and "Expires Dec" runs under Copy and Share; the pending invitations card (`PendingInvites.tsx`) cuts the email to "sam.invited@e…" and wraps the meta over five lines beside Resend and Revoke.

**Build.** At narrow widths put each card's actions on their own row under the details (or in a menu if a row doesn't fit), let the details run the card's full width, and let the email wrap (`break-all`/`overflow-wrap:anywhere`) or show in full. Wider screens keep today's side-by-side layout if it fits. The "Couldn't load this link" error is B-830, not this.

**Acceptance criteria.**

- [ ] Component test at 375px: the invite link's details don't sit beside its Copy and Share buttons (the buttons start below the details), and no text overlaps them.
- [ ] Component test at 375px: a pending invite shows its full email, and Resend and Revoke sit below it.

## Slice 82: The header's right links don't overlap the recipient selector at medium widths (B-848)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/app-shell.md · Tests: component (browser)

**Problem.** On medium-sized screens the header's right nav links overlap the recipient (care group) selector and the header menu (`routes/app/layout/`: `route.tsx`, `SectionNav.tsx`, `GroupMenu.tsx`, `UserMenu.tsx`).

**Build.** Find the widths where they collide and fix the layout so nothing overlaps at any width from phone to desktop: let the selector truncate its name, move the breakpoint where the section links join the header, or let the links shrink, whichever keeps every link reachable. Keep the phone tab bar and desktop header as they are where they fit. Frame tests pin the header's regions (`frame.browser.test.tsx`, `staff.browser.test.tsx`): keep their order or update them in this slice.

**Acceptance criteria.**

- [ ] Component test at several widths across the medium range (for example 640, 768, 900 and 1024px): the section links' boxes don't intersect the group selector's or the header menu's.
- [ ] The existing frame tests still pass.

## Slice 83: Timeline View menu says Condensed and Full (B-849)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md · Tests: component (browser)

**Problem.** The timeline View menu's layout choices read "Rows" and "Cards".

**Build.** In `routes/app/groups/timeline/TimelineViewMenu.tsx`, the labels become "Condensed" (was Rows) and "Full" (was Cards); the ids (`rows`, `cards`) and saved preference stay, so no one's choice changes. Update the comment, the test helper `setView` in `timelineWorld.tsx` and any test or doc that finds the options by their old names.

**Acceptance criteria.**

- [ ] Component test: the View menu offers "Condensed" and "Full", and picking each still switches the layout.
- [ ] No test or screen still names the layout "Rows" or "Cards".

## Slice 84: Timeline Full view shows live notes' rich text (B-850)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md, docs/domain/live-notes.md · Tests: component (browser)

**Problem.** In the timeline's Full (cards) view, a live note shows as plain text, losing its headings, lists and bold.

**Build.** Find what the timeline has for a live note's body (a stored snapshot or the Yjs doc) and render its formatting in `TimelineEntryCard`/`components/entry/EntryBody.tsx` in Full view only (Condensed keeps its two-line plain clamp), read-only, with mentions shown as in the editor. Reuse the Tiptap setup in `components/notes/` (a non-editable editor or its schema's HTML output); search highlighting may stay plain-text if it can't mark rich text, say so. **Stop and say so in the hand-off** if it needs a schema or sync change, loading every note's Yjs doc per card, or makes the timeline visibly slower: then it outgrows a fix.

**Acceptance criteria.**

- [ ] Component test: in Full view a live note with a heading, a list and bold text renders them as `h`, `li` and `strong` elements, not editable.
- [ ] Component test: in Condensed view the same note still shows its plain two-line clamp.

## Wave 15 (written 2026-11-25 by the orchestrator, from the triaged fixes-ui items)

## Slice 85: Quick entry previews title events with Event, not Appointment (B-857)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md, docs/domain/appointments.md · Tests: unit (`packages/data`)

**Problem.** Quick entry's parser still titles an event line "Appointment with <provider>", "<words> appointment" or "Appointment" (`packages/data/src/db/schema/assistant/quickEntry.ts`, the `title` for a keyword line, near line 1728). B-537 made Event the one word app-wide.

**Build.** The titles become "Event with <provider>", the typed words alone, capitalized ("Dental cleaning", not "Dental cleaning event"), and "Event". The parser still recognizes "appointment", "appt" and "visit" as keywords: only its output wording changes. Update `quickEntry.test.ts`, `quickEntryPreview.test.ts` and any other test, browser check (`scripts/browser-checks/`) or connector text that asserts the old titles (grep for "Appointment with" and `appointment"`).

**Acceptance criteria.**

- [ ] Unit test: "appointment with Dr. Lee tomorrow 3pm" previews the title "Event with <provider>"; "dental cleaning appt friday" previews "Dental cleaning"; a bare "appointment tomorrow" previews "Event".
- [ ] No test, browser check or screen still expects an "Appointment" title from quick entry.

## Wave 16 (written 2026-11-26 by the orchestrator, from the triaged fixes-ui items)

Slices 86–94. Slice 90 is blocked by 89 (same file, `OfflineBanner.tsx`); the others are independent. Still held: B-694, B-325.

## Slice 86: The front page's hero buttons sit side by side on a phone (B-885)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/marketing.md · Tests: component

**Problem.** On a phone the front page hero's two call-to-action buttons wrap onto two lines (`apps/web/app/routes/marketing/home/`, `routes/marketing/sections/Sections.tsx`).

**Build.** The two buttons fit side by side at 360 px wide and up (shorter padding or size on small screens, `flex-nowrap`, no text wrapping inside a button); the wider layout is unchanged. Don't change the copy.

**Acceptance criteria.**

- [ ] Component test at a 360 px viewport: the hero's two buttons share one row (same top) and neither label wraps.

## Slice 87: Quick entry's suggestion popovers don't overlap; Tab completes one suggestion (B-897, B-900)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md, docs/domain/components.md · Tests: component

**Problem.** In quick entry (`components/quick-entry/`: `QuickEntryBox.tsx`, `QuickEntryCompletions.tsx`, `QuickEntrySuggestions.tsx`), the medication autocomplete popover covers the event suggestion box (B-897). Tab does nothing useful in the autocomplete (B-900).

**Build.** The autocomplete opens **above** the input and the suggestion box stays **below**, so neither covers the other (keep it on screen near the top edge: flip below only when there's no room above, and then the suggestion box still isn't covered). Tab: with exactly one autocomplete suggestion, Tab completes it and keeps focus in the input; with several, Tab moves focus into the suggestion list (the first item) so arrows and Enter pick one; with none, Tab moves on as usual. Escape still closes the list.

**Acceptance criteria.**

- [ ] Component test: typing a medication name with the event suggestion showing, the autocomplete's box sits above the input and doesn't intersect the suggestion box.
- [ ] Component test: one suggestion, Tab completes it and focus stays in the input; several, Tab focuses the first suggestion; none, Tab leaves the input.

## Slice 88: Quick entry reads type words without a colon and 'add' as a cue (B-902)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md · Tests: unit (`packages/data`)

**Problem.** The parser (`packages/data/src/db/schema/assistant/quickEntry.ts`) only takes a kind from prefixes like `t:`, `task:`, `todo`, `to-do:`, `to do:`. "to-do call the pharmacy", "add todo …", "add note …", "add event …" don't pick their kind.

**Build.** A leading type word picks its kind with or without a colon (`todo`, `to-do`, `to do`, `task`, `note`, `event`, and whichever other kind words the parser already knows). A leading `add` followed by a type word is a cue: both words are dropped and the kind is set. `add` not followed by a type word stays part of the text ("add salt to diet" is not a kind cue and keeps its words). Don't misread a type word that is the start of ordinary text when the existing rules already treat it as text (keep every existing test green; if one conflicts with this item, follow the item and note it in the hand-off). Update the prefixes list in `docs/domain/assistant.md`'s wording only through the hand-off (loops don't edit docs: say what changed).

**Acceptance criteria.**

- [ ] Unit tests: "to-do call the pharmacy", "todo call the pharmacy", "add todo call the pharmacy", "add to-do call the pharmacy" each parse as a to-do titled "Call the pharmacy" (or the parser's usual casing); "add note slept well" is a note; "add event dentist friday 3pm" is an event; "add salt to diet" keeps "add" in its text and isn't given a kind by the cue.

## Slice 89: The offline banner no longer shows at random while online (B-904)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/sync.md, docs/domain/app-shell.md · Tests: component

**Problem.** After B-840's 10 s grace (`routes/app/layout/OfflineBanner.tsx`), the banner still appears at random while online, mostly on local dev.

**Build.** Find the cause first, on the dev stack: log what flips the status the banner reads (PowerSync `connected`, `navigator.onLine`, or whatever it uses) with timestamps and reasons. Leads: a cold dev load (Vite unbundled modules, the PowerSync worker and WASM) taking over 10 s to connect; dev server restarts or HMR reloads; the local PowerSync container closing streams, or the 5-minute token refresh (`auth.ts`) leaving `connected` false longer than a retry. Fix the cause. If it is dev-only and not reachable in production, widen the grace on dev only (by `import.meta.env.DEV`), and say so. The banner should mean "you're offline", so prefer `navigator.onLine` plus a failed reconnect over a single PowerSync disconnect if that's the cause. Remove the logging before hand-off (or leave it behind a dev-only flag). The hand-off names the cause found.

**Acceptance criteria.**

- [ ] Component test (beside `offlineBanner.browser.test.tsx`) covering the cause found: e.g. a stream that drops and reconnects within the grace, or a token refresh, never shows the banner; a real offline still shows it after the grace.

## Slice 90: The offline banner is a kit banner and doesn't shift the page (B-905)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md, docs/domain/components.md, docs/domain/app-shell.md · Tests: component · Blocked by: slice 89

**Problem.** `OfflineBanner.tsx` is a hand-rolled `<p>` in the page flow under the header, so it pushes the page down when it opens.

**Build.** Build it from the kit: `ui/Notice` if it fits, else a banner variant added to `ui/` (and to the `/dev/ui` gallery), per ui-kit.md. Show it without moving content: overlaid just under the header (absolutely or fixed positioned within the frame), never covering the header, the tab bar or an open sheet. Keep its live region (`role="status"` or what it has), `print:hidden`, and slice 89's timing.

**Acceptance criteria.**

- [ ] Component test: the banner renders through the kit component; showing it doesn't change the main content's top offset (measure before and after); it doesn't overlap the header.

## Slice 91: Today's add-care-period button sits next to the care period (B-906)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/timeline.md, docs/domain/care-periods.md · Tests: component

**Problem.** On the timeline's Today header (`routes/app/groups/timeline/DayHeader.tsx`), the add-a-care-period icon sits far from the care period display.

**Build.** Put the button right beside the care period display (a small gap, one group), at every width; nothing else on the header moves. Keep its label and hit size.

**Acceptance criteria.**

- [ ] Component test (beside `timelineCarePeriods.browser.test.tsx`): the button's left edge is within a few pixels (say 16 px) of the care period display's right edge, at phone and desktop widths.

## Slice 92: One standard full-page loader inside the app frame (B-908)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md, docs/domain/components.md, docs/domain/app-shell.md · Tests: component

**Problem.** In-app full-page loads use `ui/Loading`'s small inline spinner (`components/shell/FirstSyncPending.tsx`: "Getting your care groups…"), not the app loader's look (`brand/AppLoading.tsx`).

**Build.** A `ui/` page loader with AppLoading's look (the mark, spinner and message, centred in the content area), shown inside the `/app` frame under the header, with a custom message. Optional, configurable "Go back" button to cancel a load, and a watcher that after a configurable threshold (default about 10 s) shows a "this is taking a while" prompt with Go back. Go back uses history when there is any, else the groups list (`appUrls`). Reuse AppLoading's styles (share them, don't copy); AppLoading itself stays root's script-free HydrateFallback. Add it to the `/dev/ui` gallery. Move FirstSyncPending onto it. The other `ui/Loading` uses (home route, RemindMeSheet, VisitPrepSheet, GoogleCard) are inline or in sheets: move only the home route if it's a full-page load, leave the rest.

**Acceptance criteria.**

- [ ] Component test: the loader shows its message; the slow prompt appears only after the threshold (fake timers); Go back navigates back, or to the groups list with no history. No exact-wording asserts.
- [ ] FirstSyncPending renders through the new loader (its test updated).

## Slice 93: Providers list: Condensed and Full layouts, sharing the timeline's control (B-909)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/providers.md, docs/domain/timeline.md, docs/domain/components.md, docs/domain/app-shell.md · Tests: unit, component

**Problem.** The timeline has a Condensed/Full layout choice (the Layout section of `routes/app/groups/timeline/TimelineViewMenu.tsx`, saved as `userPreferences.timelineView` through `useTimelineView` and `saveSettings`); the providers list has none.

**Build.** Lift the layout items and their icons (lucide `List` for Condensed, `LayoutList` for Full) into one shared piece in `components/` (or `ui/` if it's generic) used by both the timeline's menu and the providers list. Add a separate optional `providersView` key to `userPreferencesZSchema` (`packages/data/src/db/schema/app-shell/userPreferences.ts`; jsonb, no migration; same values as `TIMELINE_VIEWS`, default Condensed), with a resolver like `resolveTimelineView`, and a hook like `useTimelineView`. The providers list (`routes/app/groups/providers/`: `ProviderListItem.tsx`, `DirectoryResults.tsx`) gets a dense one-line row for Condensed (name, specialty, the main contact action) and today's fuller item for Full. The timeline's behaviour is unchanged. The user's choice (2026-11-26): separate settings. If this runs past 12 files, hand off what's done and say so.

**Acceptance criteria.**

- [ ] Unit test: `providersView` parses, and resolves to Condensed when unset; the timeline's key is unaffected.
- [ ] Component test: the providers list shows Condensed rows by default; choosing Full switches to the fuller items and saves `providersView`; the timeline's menu still shows its layout choice through the shared piece.

## Slice 94: The printed weekly sheet marks a dose given, skipped or refused (B-916)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/medications.md · Tests: unit, component

**Problem.** The weekly medication sheet (`routes/app/groups/medications/print/week/`: `weeklySheet.ts`, `WeeklyChart.tsx`, `route.tsx`) only leaves room to mark a dose given.

**Build.** Each slot gets three small marks to circle or tick: G (given), S (skipped), R (refused), with a legend on the sheet saying what each means, so the paper matches the app's dose states and an AI can read a photo of it (clear, separate boxes). Drop PrintAllergies and PrintConditions from the weekly sheet (they stay on the medication list print) and use the room for the marks. Keep it on one page at the sizes it fits today.

**Acceptance criteria.**

- [ ] Unit test (`weeklySheet.test.ts`) or component test: each slot has the three marks; the legend is present; the weekly sheet no longer renders allergies or conditions, and the medication list print still does (`print.browser.test.tsx`).

## Wave 17 (written 2026-11-26 by the orchestrator, from B-694 now that the user approved every split)

B-694's notes are the spec; read them all (`pnpm backlog show B-694`). Approved splits: **Medication** Essentials (Name*, Type*, Strength and Dose each time on one row, side by side on phones too, Schedule, Prescriber, Pharmacy) | Details (Form, Directions, Conditions, Why it's taken, Started on) | Refills (Refills left, Rx number, Last filled, Quantity); **Provider** Essentials (Type*, Name*, Specialty, Practice for the types that have one, Phones) | More (Email, Address, Website, Primary, Past); **Condition** no tabs. Other forms unchanged.

Every slice: no migration, no dependency; don't edit `docs/` or `apps/web/test/` (orchestration-split-3 holds them; the orchestrator folds docs at landing: say in the hand-off what the docs should record). If a slice runs past 12 files, hand off what's done and say so.

## Slice 95: One shared tabs component: page tabs as links, form tabs as in-place panels (B-694)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md, docs/domain/components.md · Tests: component

**Problem.** `components/ui/TabNav.tsx` is route links only; form tabs need the same look but must switch in place without navigating or unmounting fields.

**Build.** One shared tabs piece in `components/ui/` that owns the look (bar, spacing, the whole-section current fill from B-683, icon, count, 320px phone width without horizontal scroll), with two behaviours: page tabs (refactor `TabNav` onto it: same props, links in a nav, `aria-current`, URLs unchanged, so its callers don't change) and form tabs (a tablist with panels switching in place; React Aria Tabs is allowed in `ui/`). Form tabs: every panel stays mounted (hidden ones keep their values and submit); a tab can show a "has content" marker and an error marker; a helper (or built-in behaviour) that, given a field name or element with an error, switches to the panel holding it and focuses the field, for both native validation (`invalid` events) and server issues. Export it from `components/ui/index.ts` and add both variants to the `/dev/ui` gallery (`routes/dev/ui/`).

**Acceptance criteria.**

- [ ] `TabNav.browser.test.tsx` passes unchanged (or with only import changes), including the dark contrast test.
- [ ] Component test: form tabs switch panels in place with arrow keys and click; hidden panels stay in the DOM and their inputs keep typed values and are included in `FormData`.
- [ ] Component test: an invalid field on a hidden panel switches to its tab, focuses it, and the tab shows an error marker; the content marker shows when told to.
- [ ] The gallery test covers the new entry.

## Slice 96: Provider form on two tabs, Essentials and More (B-694)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/providers.md, docs/domain/ui-kit.md, docs/domain/components.md · Tests: component

**Blocked by:** slice 95.

**Build.** `components/providers/ProviderForm.tsx` uses slice 95's form tabs to the approved split. Save (`FormFooter`) stays visible on every tab. Editing opens on Essentials; More shows the content marker when it holds a saved value. A server or native error on More switches there and focuses the field. The sheet's discard prompt (`providerSheetGuard.ts`) still counts fields on every tab.

**Acceptance criteria.**

- [ ] Component test: a new provider saves from Essentials alone; a value typed on More survives switching back and is saved.
- [ ] Component test: editing a provider with an email opens on Essentials with More marked; an invalid email switches to More and focuses it; the discard prompt fires for a change made only on More.

## Slice 97: Medication form on three tabs, Essentials, Details and Refills (B-694)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/medications.md, docs/domain/ui-kit.md, docs/domain/components.md · Tests: component

**Blocked by:** slice 95.

**Build.** `components/medications/MedicationForm.tsx` uses slice 95's form tabs to the approved split; Strength and Dose each time share one row, side by side on phones too. The tabs replace the "Prescription details" fold (`hasPrescriptionDetails`, `detailsOpen`, the `data-prescription-details` focus path): every type shows every field on its tab. Save stays visible on every tab; editing opens on Essentials, with the content marker on tabs holding saved values; errors switch tabs and focus the field; the discard prompt counts every tab. Leave the Schedule field as it is (slice 98 changes it). Update `medicationForm.browser.test.tsx` where it tested the fold.

**Acceptance criteria.**

- [ ] Component test: a new medication saves from Essentials alone; values on Details and Refills survive switching and are saved.
- [ ] Component test: editing one with an Rx number opens on Essentials with Refills marked; an error on Refills switches there and focuses the field; the fold is gone for every type.

## Slice 98: Medication schedule: At set times opens an overlay, the form shows a summary (B-694)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/medications.md, docs/domain/ui-kit.md, docs/domain/components.md · Tests: component

**Blocked by:** slice 97.

**Build.** In `ScheduleFields.tsx` (used by the medication form), choosing At set times opens an overlay (the passes or times and their amounts) instead of expanding inline; on closing it the form shows a short summary of the chosen times with a way to edit them, so Essentials stays about one iPhone 16 screen. The overlay's values still submit with the form (keep them in the form, e.g. mounted hidden inputs), errors in them reopen the overlay at the field, and the discard prompt still counts them. Use the kit's sheet or dialog patterns over a sheet (read ui-kit first).

**Acceptance criteria.**

- [ ] Component test (`medicationPassSchedule.browser.test.tsx` or the form test): choosing At set times opens the overlay; after choosing times and closing it, the summary lists them and Edit reopens it; saving sends the chosen times.
- [ ] Component test: an existing medication on set times shows the summary, not the inline fields; an invalid amount reopens the overlay at that field.

## Wave 18 (written 2026-11-26 by the orchestrator, from the triaged fixes-ui items)

Every slice: no migration, no dependency. Slices 99, 100 and 101 run in parallel; 102 waits for 99 (both edit `DayHeader.tsx`'s neighbourhood).

## Slice 99: Timeline entry's copy-link moves into the ⋯ menu (B-899)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md · Tests: component

**Problem.** Each timeline entry carries its own "get link" icon beside the ⋯ menu, in both the full and easy views, which crowds the row. tags-2's quick tags (B-892) will build on these rows, so this lands first.

**Build.** Drop the per-entry `CopyLinkButton` from `routes/app/groups/timeline/TimelineEntryRow.tsx` (and the easy view's rows or `TimelineEntryCard.tsx`, wherever an entry shows one) and add a "Copy link" item to the entry's ⋯ menu (`components/entry/entryActionItems.ts`, `EntryActions.tsx`), copying the same path `timelineLinks.ts` gives today, with the same confirmation it shows now. Readers who can't write still get the item (copying a link isn't a write); if they have no ⋯ menu today, give them one with just that item. The day header's copy-link button stays as it is. Delete `CopyLinkButton.tsx` only if nothing uses it any more (the day header still does).

**Acceptance criteria.**

- [ ] Component test (`timelineCopyLink.browser.test.tsx`, updated): an entry row shows no copy-link button; its ⋯ menu has "Copy link", which copies the entry's link, in the full and the easy view.
- [ ] Component test: a reader (no write role) can open the menu and copy the link.
- [ ] `entryActionItems.test.ts`: the copy-link item is present for writers and readers.

## Slice 100: Provider specialty suggests common specialties (B-923)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/providers.md, docs/domain/ui-kit.md · Tests: component

**Problem.** Specialty is free text in the provider form (Essentials tab), so people type it from scratch and spell it differently.

**Build.** In `components/providers/ProviderForm.tsx`, give the specialty field a native `<datalist>` of suggestions per provider type, beside `SPECIALTY`: for clinicians a fixed list of common specialties (Primary care, Cardiology, Oncology, Neurology, Physical therapy, Dermatology, Gastroenterology, Endocrinology, Psychiatry, Orthopedics, …); for practices, pharmacies and other, a short list matching their label (e.g. Retail, Mail order, Compounding, Specialty for pharmacies). Typed values still save unchanged. Keep the list in a small pure module (e.g. `lib/providers/specialties.ts`) so it's testable. Use the kit combo box only if a datalist can't be made to work with the kit's `Field`; say so in the hand-off.

**Acceptance criteria.**

- [ ] Unit test: each type has a non-empty, de-duplicated suggestion list.
- [ ] Component test: the specialty input is linked to a datalist whose options are that type's suggestions, and changing the type changes them.
- [ ] Component test: a value not in the list still saves.

## Slice 101: Provider page header actions fit on a phone (B-924)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md, docs/domain/providers.md · Tests: component

**Problem.** On a phone, the provider page's Copy to another group, Tags and Edit buttons overlap the provider's name and Edit runs off the right edge (user screenshot, a pharmacy, dark theme). `components/ui/DetailHeader.tsx` expects Edit plus a ⋯ menu in a `shrink-0` actions column, but `routes/app/groups/provider/ProviderHeader.tsx` passes three labelled buttons.

**Build.** On the provider page keep Edit and move Copy to another group and Tags into a ⋯ menu, matching the other DetailHeader pages (todo, period, profile, medication). Check those four pages for the same overflow at phone width and fix any that shows it the same way. Change `DetailHeader` itself only if the title can still be overlapped with a well-formed actions column (e.g. it needs `min-w-0` on the title); keep its API.

**Acceptance criteria.**

- [ ] Component test at phone width (375px): on the provider page the actions don't overlap the title and nothing overflows the header; Copy to another group and Tags are in the ⋯ menu and still work.
- [ ] Component test (or the existing `DetailHeader.browser.test.tsx`): a long title wraps or truncates beside Edit and ⋯ without overlap.

## Slice 102: Today header's Change care period arrows sit 6px from the icon (B-925)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md, docs/domain/care-periods.md · Tests: component

**Blocked by:** slice 99.

**Problem.** After B-906, the Change care period arrows sit about 8px from the period's icon, against 6px between the icon and the text. In `routes/app/groups/timeline/DayHeader.tsx` (`DayPeriod`) the row's gap is `gap-1.5`; the Change button is a ghost sm square (32px box, 16px icon, 8px padding a side) pulled in by `-me-1.5`.

**Build.** Change the Change button's `-me-1.5` to `-me-2` so both gaps are 6px; the hit box stays full size. Check both views (easy uses `ICON_LG` on the period icon) and adjust the easy one if its gap differs.

**Acceptance criteria.**

- [ ] Component test (`timelineCarePeriods.browser.test.tsx`): the gap from the arrows' icon to the period icon equals the period icon to text gap, within 1px, in the full and the easy view; the button's box is still 32px.

## Wave 19 (written 2026-11-27 by the orchestrator, from the triaged fixes-ui items)

Every slice: no migration, no dependency. Slices 103–105 touch separate files and run in parallel. Still held: B-325 (Capacitor).

## Slice 103: Provider page's linked entries use the timeline's entry row (B-937)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md, docs/domain/providers.md · Tests: component

**Problem.** `routes/app/groups/provider/LinkedEntries.tsx` builds its own rows (kind icon, title, day and time), so a linked note or event looks different from the same entry on the timeline: no live dot, no cancelled badge, no open-todos mark.

**Build.** Render each linked entry with the timeline's row (`routes/app/groups/timeline/TimelineEntryRow.tsx`, or the smallest shared piece of it), so it looks the same as on the timeline and opens its entry. Check which of the row's parts need timeline context (the ⋯ menu's actions, filter links, search marks, author, `useCopyLink`): pass what fits on the provider page, leave out what doesn't (no filter links: they'd point at the timeline's filters from another screen; a viewer still gets no Delete). Rows here are not grouped by day, so the row must show the day as well as the time. If reuse needs a prop or a small split in the timeline folder, make it there and keep the timeline's own rows unchanged. Keep the empty state and the live query.

**Acceptance criteria.**

- [ ] Component test: a linked note and a linked event render with the timeline row's markup (the same data attributes or roles the timeline's row tests use), with their day and time, and each opens its entry.
- [ ] Component test: a cancelled linked event shows the cancelled badge.
- [ ] The timeline's own row tests still pass unchanged; grep `scripts/browser-checks/` and other tests for `data-linked-entries` and `data-entry-id` and update any that assert the old markup.

## Slice 104: Medication names list brand names in parentheses (B-939)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/medications.md, docs/domain/assistant.md · Tests: unit

**Problem.** `apps/web/app/lib/medications/medicationNameList.ts` lists about 200 generic names only, so typing "Tylenol" suggests nothing and a family who knows a medication by its brand can't find it.

**Build.** Add the common US brand name(s) in parentheses to each entry that has one, e.g. `Acetaminophen (Tylenol)`, `Atorvastatin (Lipitor)`; at most two brands per name, the best known first; entries without a well-known brand stay as they are. Keep the list alphabetical by generic, one entry per medication, names only, and keep the look-alike rule (each shown in full; a pick is the only way one fills the field). Update the file's header comment. The shared matcher (`lib/core/nameSuggestions.ts`) already matches any word of a name, so "Tylenol" should suggest `Acetaminophen (Tylenol)`; confirm with tests rather than changing it. Then confirm the text matchers find a brand word in a saved name: quick entry's `matchMedication` (`packages/data/src/db/schema/assistant/quickEntry.ts`, which splits names into words) for "gave Tylenol" against a medication saved as `Acetaminophen (Tylenol)`; fix only if a test shows it fails. The connector's dose tools take ids, so no change there. Don't touch medications already saved under a generic name (no data change).

**Acceptance criteria.**

- [ ] Unit test (`medicationNames.test.ts`): typing "tylenol" suggests "Acetaminophen (Tylenol)"; typing "acetamin" suggests it too; a group's own saved "Acetaminophen" still comes first and isn't duplicated by the curated entry only when their folded text is the same (document what happens when it differs).
- [ ] Unit test (quick entry's tests): "gave Tylenol" matches a group medication named "Acetaminophen (Tylenol)", and "gave acetaminophen" still does.
- [ ] The list stays alphabetical and free of duplicates (a test checks both).

## Slice 105: Provider rows show the primary phone and address (B-940)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/providers.md · Tests: component

**Problem.** `routes/app/groups/providers/ProviderListItem.tsx`'s full row shows no contact details (B-422), so reading a number aloud to a front desk means opening the provider. The condensed row has no provider type icon.

**Build.** Full row: under the details line, print the primary phone number and the address in full as readable text, each a link (`tel:`; the maps link `contactActions.ts` already builds), and an email icon button when there is an email. Use the provider's existing contact helpers in `lib/providers/contactActions.ts` (and tidy the stale comments about directory rows there and in `components/providers/ContactActions.tsx`). The links sit above the row's stretched name link (`relative z-10` or as condensed's `ContactActions` does), each at least 44px tall to tap, and wrap rather than truncate the number; a past provider's stay muted. Condensed row: the same `ProviderTypeIcon` as the full row, before the name. This reverses B-422's no-contact-links rule for the full view: say so in the hand-off (the orchestrator folds it into `docs/domain/providers.md`; loops don't edit docs).

**Acceptance criteria.**

- [ ] Component test: a full row with a phone, address and email shows the number and address as text, with `tel:` and maps links, and an email link with an accessible name; the name link still opens the provider.
- [ ] Component test: a full row with none of them shows no contact line and no gap.
- [ ] Component test: a condensed row shows the provider type icon.
- [ ] Grep tests and `scripts/browser-checks/` for assertions that full rows have no contact links (B-422) and update them.

## Wave 20 (written 2026-11-27 by the orchestrator, from the triaged fixes-ui items)

Every slice: no migration, no dependency. Slices 106 and 107 touch separate files and run in parallel. Still held: B-325 (Capacitor).

## Slice 106: First load shows a friendlier loading screen with progress (B-957)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/app-shell.md, docs/domain/sync.md · Tests: component, unit

**Problem.** From sign-in to the first timeline row takes about 2 s on a 4G phone and 4 s on 3G (B-764). Meanwhile the user sees the mark and "Loading…" (`components/brand/AppLoading.tsx`, root's `HydrateFallback`) and then "Getting your care groups…" (`components/shell/FirstSyncPending.tsx`), with no sense that anything is moving.

**Build.** One shared loading display with a short, friendly step line and a progress bar, used by both screens (extend `LoadingMark`, which `ui/PageLoading` shares, rather than making a second look). The steps, in order: opening the app (route chunks loading), opening your device copy (the local database, `lib/sync/client`), syncing your care groups (PowerSync's first sync: connecting, then `downloadProgress` when it has one, so the bar moves on a big download), and opening the screen. Keep the step state in one small client-only store under `lib/sync/` (or `lib/app-shell/`, whichever owns the startup), that the startup code advances and the display reads (`useSyncExternalStore`); never a server loader. Before scripts run (the server's page and the native SPA's file) the display shows its first step with no bar movement, as today; app.css's 300 ms invisible start and the reduced-motion rule stay (reduced motion: no animated bar, just the step line). The bar never moves backwards; a step that is skipped (a returning device with the copy already synced) is passed over, so a fast start still looks like today. Words: warm and short ("Opening Caretook…", "Getting your notes ready…", "Syncing your care groups… 40%"); no technical words (no "WASM", "database", "sync stream"). It still says nothing about being offline (the frame's banner does). Accessible: the bar is a `<progress>` with a label, the step line a polite live region that announces a step change, not every percent.

**Acceptance criteria.**

- [ ] Unit test: the startup store moves forward through the steps, never back, skips steps, and maps download progress to a percentage.
- [ ] Component test: the loading display shows the current step's words and a labelled progress bar; with no progress it shows the step only.
- [ ] Component test (`FirstSyncPending.browser.test.tsx`): first sync in progress shows the syncing step with its percentage; done still reruns the loaders.
- [ ] Grep tests and `scripts/browser-checks/` for "Loading…" and "Getting your care groups…" and update any that assert the old words.

## Slice 107: Live note full screen fills the screen, its title in the note's bar (B-962)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/live-notes.md · Tests: component

**Problem.** The live note full screen (`components/notes/NoteFullScreen.tsx`, B-765) keeps a centred `max-w-3xl` column with padding and its own title row (the entry's heading and the editor avatars) above the editor frame, which keeps its rounded border, so on a phone it wastes width and reads as a card on a page, not full screen.

**Build.** In full screen, the editor frame fills the dialog edge to edge: no max width, padding, border or radius, and safe-area aware (`env(safe-area-inset-*)` padding inside the bar and the text, so nothing sits under a notch). Drop the separate title row. The title (short, truncated, what the note is attached to: the `title` the caller passes today) and the avatars (`aside`) move into the frame's bar (`LiveNotesEditor.tsx`, the `BAR` row with the full screen toggle), left of Exit full screen; the dialog keeps its accessible name. Layout: on a wide screen one row (title, avatars, the writer's toolbar, Exit); on a phone, title + avatars + Exit on the first row and the toolbar on its own row below, so the toolbar never squeezes the title. On the page (not full screen) the bar looks as today: no title in it (the page has its heading). A viewer (no toolbar) still gets the title, avatars and Exit. The text area scrolls inside the frame; the keyboard handling (visual viewport height) and Escape behaviour stay.

**Acceptance criteria.**

- [ ] Component test: in full screen the bar holds the title, the avatars and Exit full screen, and there is no separate heading row; the dialog's accessible name is the title.
- [ ] Component test: a viewer in full screen sees the title and Exit, and no toolbar.
- [ ] Component test: not in full screen, the bar has no title.
- [ ] Existing NoteFullScreen and live notes tests still pass; grep tests and `scripts/browser-checks/` for `data-note-full-screen` and the old heading and update any that assert it.

## Wave 21 (written 2026-11-27 by the orchestrator, from the triaged fixes-ui items)

Slices 108 and 109 share no file and run in parallel.

## Slice 108: Marketing home says AI providers will not keep or train on your data (B-975)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/marketing.md · Tests: component

**Problem.** The marketing home's "Not for AI training" answer (`apps/web/app/routes/marketing/home/content.ts`, the `noAiTraining` item) ends "If we add AI features, their providers may not keep your data or train on it." "May not" reads as "might not", the opposite of the promise (AGENTS.md _Compliance_: AI vendors that don't retain or train on our data).

**Build.** Change "may not keep your data or train on it" to "will not keep your data or train on it". Grep `apps/web/app/routes/marketing/` for the same "may not keep" wording elsewhere (privacy pages) and fix any match the same way; change nothing else.

**Acceptance criteria.**

- [ ] The home's AI answer says "will not keep your data or train on it"; no "may not keep" remains under `routes/marketing/`.
- [ ] Existing marketing tests pass (no word-for-word copy test is added).

## Slice 109: A nested todo's add-subtask button sits right-aligned on its title's line (B-980)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/todos.md · Tests: component

**Problem.** In the nested todo tree, `TodoRow.tsx` renders the `addSubtask` slot (`TodoTree`'s per-row compact `TodoQuickAdd`) under the row's text (around lines 174, 220 and 260, one per look), so it takes its own line below the title.

**Build.** In each `TodoRow` look that renders `addSubtask`, put it at the end of the title's line, right-aligned (the title truncates or wraps before it, never under it), keeping its tap target room from neighbouring controls (the row's own ⋯ or tick). When the quick add opens its input, the input may take the row's width below as it does today; only the closed button moves. Rows without `addSubtask` look exactly as today. Update the doc comment at the top of `TodoRow.tsx` ("under the row's text").

**Acceptance criteria.**

- [ ] Component test: in each look that renders it, the add-subtask button is inside the title's line (the same row container as the title), after the title.
- [ ] Component test: a row without `addSubtask` renders as before.
- [ ] Existing TodoRow, TodoTree and planner/todos tests pass; grep tests and `scripts/browser-checks/` for the add-subtask button's label and update any that assert its old place.

## Wave 22 (written 2026-11-27 by the orchestrator, from the triaged fixes-ui items)

No migration, no dependency, and no edits under `packages/data/src/domain/` (code-health holds it; `dayLabel` stays as is).

## Slice 110: Timeline day headers abbreviate the weekday on phones (B-999)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md · Tests: component

**Problem.** A timeline day header that shows a day and date ("Wednesday, Nov 18") wraps on small phones, crowding the period, copy-link and + actions beside it.

**Build.** Below the `sm` breakpoint the heading shows the short weekday ("Wed, Nov 18", "Wed, Nov 18, 2025"); from `sm` up, the full name as today. "Today", "Yesterday" and "Tomorrow" are unchanged. Derive the short form in the app (a small helper in `lib/timeline/`, from the day's key or moment, the viewer's zone and locale, or by passing a short label beside `label` from `groupByDay`), never by editing `dayLabel` in `packages/data`. Render both in `DayHeader.tsx`'s `<h3>` with CSS toggling (`sm:hidden` / `hidden sm:inline`), so there's no layout jump and SSR matches; the heading's accessible name stays the full label (the copy-link and + labels keep using `label`). Easy mode's header follows the same rule if it shows a weekday and date.

**Acceptance criteria.**

- [ ] Unit test for the helper: a past day gives "Wed, Nov 18"-style text, a past year adds the year, and Today/Yesterday/Tomorrow come back unchanged.
- [ ] Component test (`DayHeader`/timeline): at phone width the visible heading text is the short form, at a wider width the full form, and the heading's accessible name is the full label at both.
- [ ] Existing timeline tests pass; grep tests and `scripts/browser-checks/` for full weekday heading text they match and update any that break.

## Wave 23 (written 2026-11-28 by the orchestrator, from the triaged fixes-ui items)

No migration, no dependency. The three slices run in parallel; slice 113 stays inside `components/tags/` so it doesn't collide with slice 111's entry display.

## Slice 111: One shared timeline entry display with a Full and a Condensed look (B-1015)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md · Tests: component

**Problem.** The timeline's two views use two components: TimelineEntryCard (in the timeline route folder; removed by this slice) (Full, "cards") and `components/entry/TimelineEntryRow.tsx` (Condensed); `TimelineEntryList.tsx` picks one (`view === "cards" ? TimelineEntryCard : TimelineEntryRow`). The user's words (2026-11-28): "I'd like for them to merge and just have a full/condensed view. Full SHOULD have more spacing between items whereas condensed has less. I like the way time is laid out on current full screen more (it leaves more column width for content). Both should use user avatar for user information the same way as the current condensed view."

**Build.** One component in `components/entry/` (keep the name `TimelineEntryRow`, or rename it with every caller updated) taking `EntryViewProps` plus a `look: "full" | "condensed"` prop, modelled on `ProviderCard`'s look (shared-displays, B-961). Both looks use the current Full card's time layout (the one leaving more column width for content) and the current Condensed row's author avatar (`AuthorCircle`) for who wrote it. Full spaces entries further apart, Condensed closer; otherwise the looks match. `TimelineEntryList` passes the look from its view; delete TimelineEntryCard. Other callers of `TimelineEntryRow` (search `EntryResultItem`, provider `LinkedEntries`, `TodoEntryLinks`, `UpcomingEntryCard` if it uses it) keep working on the look they show today's closest match to (condensed by default). Update the doc comments.

**Acceptance criteria.**

- [ ] Component test: both looks render the time in the Full layout's place and the author as the avatar; Full's entries are spaced further apart than Condensed's (a class or data attribute on the list item, not pixel values).
- [ ] Component test: switching the timeline's view switches the look on the same component; `TimelineEntryCard` is gone.
- [ ] Existing timeline, search, provider-links and todo-links tests pass; grep tests and `scripts/browser-checks/` for the card's markup or the old author text and update any that break.

## Slice 112: The Done todos show as todo trees, like the open list (B-1016)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/todos.md · Tests: component

**Problem.** `routes/app/groups/todos/DoneTodos.tsx` lists each done todo as a flat `TodoRow` (newest first, paged with Show more), so a done parent and its done subtasks show as unrelated rows, while the open list uses `TodoTree`. The user's words (2026-11-28): "We should use the tree view for complete todos instead of a weird flat view. It breaks the "unified ux" rule and is confusing."

**Build.** Done renders with the open list's `TodoTree` (the one shared display), same row look and controls (unticking reopens, as today). Page by tree: each page item is a whole done tree (a done top-level todo with its subtasks), newest completion first; Show more keeps working. A done subtask whose parent is still open stays in the open tree as today and doesn't repeat under Done. Keep the paging logic in a small pure helper (in `lib/todos/` or beside `useTodoList.ts`) so it's unit-testable. Update `DoneTodos`'s doc comment.

**Acceptance criteria.**

- [ ] Unit test for the helper: done trees come newest completion first, a page holds whole trees, and a done subtask under an open parent is left out of Done.
- [ ] Component test: a done parent with done subtasks shows under Done as one tree (subtasks nested under it, the same markup as the open tree), and Show more adds the next trees.
- [ ] Existing todos, todo-tree and planner tests pass; grep tests and `scripts/browser-checks/` for `data-todo-section="done"` and update any that break.

## Slice 113: The add-tag button lines up with the tag chips beside it (B-1021)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/tags.md · Tests: component

**Problem.** The user (2026-11-28): "add tag icon button doesn't align vertically with the tags next to it like it should". The add-tag control is shared (`components/tags/QuickTags.tsx`, with `TagChips.tsx`) and appears on: timeline row, entry page header, timeline edit; todo row, todo links, todo page header, todo edit; medication list row, MedicationTags, medication header; provider card, directory row, provider medications, provider header and actions; provider edit; search results.

**Build.** Find why the icon button sits off the chips' centre line (height, line-height, baseline alignment or margin) and fix it once in the shared control (`components/tags/`), so the button and chips share one centre line in every place above. Keep its tap target room from its neighbours. Don't edit the callers' row layouts (slice 111 is changing the timeline row); if a caller's own layout causes it, say so in the hand-off.

**Acceptance criteria.**

- [ ] Component test (`quickTagsRow.browser.test.tsx`): with chips present, the add-tag button's vertical centre matches the chips' within 1px, in a row and in a header placement.
- [ ] Hand-off names each place checked in the browser and how it looked.
- [ ] Existing tags tests pass.

## Wave 24 (written 2026-11-28 by the orchestrator, from the triaged fixes-ui items)

No migration, no dependency. The two slices run in parallel: slice 115 stays inside `components/tags/`; slice 114 doesn't touch it.

## Slice 114: Todo rows get the shared ⋯ menu (Edit, Reopen, Delete); the todo page's Edit moves into it (B-1022)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/todos.md · Tests: component

**Problem.** The user (2026-11-28): "The todo items in the planner todos tab should have a hamburger menu to the right of the add subtask icon button that allows direct edit and delete. Edit should move into the hamburger on the todo display page." And: "shared components that go back to the right place for all of that if possible".

**Build.** One shared todo menu (the existing ⋯ look: `components/ui` `Menu` with the `Ellipsis` icon, as the todo page's TodoActions (replaced by this slice) and the timeline's `EntryMenu` use; not a new hamburger icon) with Edit, Reopen (only once done) and Delete, used by `components/todos/TodoRow.tsx` (right of the add-subtask button, so it shows wherever todo rows appear: planner Todos tab, Todos page, Done) and by the todo page header (`TodoHeader`: its actions become ⋯ only). Move what both need (the menu, the delete confirm naming subtasks, `RepeatDeleteDialog`'s skip-or-stop for an open repeating todo, the intents) into `components/todos/` so there's one edit sheet and one delete flow. Each returns to where it was opened: Edit from a row opens the same edit sheet and closes back to that row's list with its scroll kept, not the todo page; Delete from a row stays on the list (the row leaves); from the todo page, Edit comes back to the page and Delete goes back to the list the page was opened from (as today). Writers only: readers see no menu. Keep the row's tap targets spaced from the add-subtask button.

**Acceptance criteria.**

- [ ] Component test: a writer's todo row shows ⋯ right of add-subtask with Edit and Delete (and Reopen when done); a reader's row shows none.
- [ ] Component test: Edit from a row on the planner Todos tab and on the Todos page opens the edit sheet and saving or closing returns to that list, not the todo page.
- [ ] Component test: Delete from a row asks the same confirm (subtask count; skip-or-stop for a repeating todo) and the row leaves while the list stays.
- [ ] Component test: the todo page header has no separate Edit button; ⋯ holds Edit, Reopen and Delete, and they behave as before.
- [ ] Existing todo, todos, todo-tree and planner tests pass; grep tests and `scripts/browser-checks/` for the old Edit button and update any that break.

## Slice 115: The add-tag button starts flush left when it wraps to its own line (B-1023)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/tags.md · Tests: component

**Problem.** Found by slice 113 (B-1021): the add-tag button is the tags list's last item with `ml-1.5` (`components/tags/TagChips.tsx`); in narrow columns (medication list row ~238px, provider page header ~246px) two chips plus +N fill the line, so the button wraps and starts 6px in from the left.

**Build.** Fix it once in `components/tags/` (e.g. the list's gap spacing the button instead of a left margin), so a wrapped button starts flush with the chips' left edge and an unwrapped one keeps its room from the last chip and its centre line (B-1021). Don't edit callers' layouts.

**Acceptance criteria.**

- [ ] Component test: in a narrow container where the button wraps, its left edge matches the first chip's within 1px; in a wide one it keeps its spacing from the last chip and its vertical centre matches the chips' within 1px.
- [ ] Existing tags tests pass.

## Wave 25 (written 2026-11-28 by the orchestrator, from the triaged fixes-ui items)

No migration, no dependency. Slices 116, 118, 119, 120 and 121 run in parallel; slice 117 waits for 116 (both edit the timeline's rows). B-1052 (todo Undo as the shared toast) waits for a later wave: it touches `routes/app/groups/planner/`, a running topic's (code-health-6) hot files.

## Slice 116: Med time rows on the timeline get the shared ⋯ menu (B-1084)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md, docs/domain/medications.md · Tests: component

**Problem.** A round's folded doses on the timeline (`routes/app/groups/timeline/PassLogItem.tsx`) have no ⋯ menu, unlike every other entry. The user (2026-11-28): the menu holds Edit, Copy link, Delete.

**Build.** Give `PassLogItem` the shared `EntryMenu` (`components/entry/TimelineEntryRow.tsx`, with `EntryActions`' items; no new menu) in the same trailing place other rows have it. Edit opens the round's pass sheet (`timelineUrls`' pass sheet, as tapping the row does today); Copy link copies its day's link; Delete removes the whole round through `removeDoses` (`components/medications/usePassLog.ts`, `lib/medications/passLogs.sync.ts`) with the shared Undo toast and no confirm. Writers with delete permission see Delete; viewers get Copy link only.

**Acceptance criteria.**

- [ ] Component test: a writer's med time row shows ⋯ with Edit, Copy link and Delete; a viewer's shows Copy link only.
- [ ] Component test: Edit opens that round's pass sheet; Delete removes the round's doses, shows the Undo toast, and Undo brings them back.
- [ ] Existing timeline and pass-log tests pass.

## Slice 117: Condensed timeline rows align the kind icon, ⋯ and avatar with the row's centre text (B-1085)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md · Tests: component

**Blocked by:** slice 116.

**Problem.** The user (2026-11-28): "icons in condensed view (type icon on left, hamburger menu and user avatar on right) aren't properly aligned with the center text", then "aligned vertically".

**Build.** In `components/entry/TimelineEntryRow.tsx`'s condensed look, centre the kind icon and the `[data-entry-aside]` / `[data-entry-trailing]` parts (⋯ and the author avatar) on the row's text line, for one-line rows and with the first line of a wrapped one. The Full look keeps its layout. Pass log rows (`PassLogItem`, which got the ⋯ in slice 116) line up the same way.

**Acceptance criteria.**

- [ ] Component test: in the condensed look, the kind icon's, the ⋯'s and the avatar's vertical centres match the title line's within 1px, for a normal entry and a med time row.
- [ ] Existing timeline tests pass.

## Slice 118: The filter control uses a filter icon, not a settings-like one (B-1091)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md · Tests: component

**Problem.** The filter buttons use lucide's `SlidersHorizontal`, which reads as settings (`components/ui/FilterMenu.tsx`, `routes/app/groups/timeline/TimelineFilters.tsx`).

**Build.** Swap it for lucide's filter icon (`ListFilter`, or `Funnel` if the pinned lucide has it and it reads better) in both places, so every filter control shows the same icon. Grep for any other `SlidersHorizontal` used as a filter and swap it too. No other change.

**Acceptance criteria.**

- [ ] Component test: the shared filter menu's button and the timeline's filter button render the filter icon (a test id or the lucide class, not markup snapshots).
- [ ] Existing filter-menu and timeline-filter tests pass.

## Slice 119: A symptom's entry count in the catalog links to the timeline filtered to it (B-1048)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md, docs/domain/tags.md · Tests: component

**Problem.** An alpha tester wants to find the last time a symptom happened without scrolling. The user (2026-11-28): no link at 0 entries.

**Build.** In `routes/app/groups/settings/symptoms/SymptomCatalogRow.tsx`, make the entry count (`entryCount`) a link to `timelineUrls.timeline(groupId, …)` with the filter search `lib/timeline/timelineFilters.ts` builds for `kind=symptom` and that symptom (`symptom=<id>`); plain text, no link, at 0. Use the same shared link look other in-row links use. If the tags settings rows (`routes/app/groups/settings/tags/TagSettingsRow.tsx`, `itemCount`) can link to a list filtered to that tag the same way with an existing URL, link them the same way; else leave them and say so in the hand-off.

**Acceptance criteria.**

- [ ] Component test: a symptom with entries shows its count as a link to the timeline with `kind=symptom&symptom=<id>`; one with 0 shows plain text.
- [ ] Component test: following the link opens the timeline with that symptom filter on.
- [ ] Existing symptom catalog (and tag settings, if changed) tests pass.

## Slice 120: Pull down to refresh in the installed app (B-1047)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/app-shell.md · Tests: component

**Problem.** The installed PWA (display-mode standalone) has no reload control; a tester had to close and reopen the app to recover a stuck screen (B-1046).

**Build.** In the `/app` frame (`routes/app/layout/route.tsx`, a small hook beside it), only when `matchMedia("(display-mode: standalone)")` matches: pulling down past a threshold while the page is scrolled to the top shows a small pull indicator (a kit spinner or arrow, with an accessible label) and on release reloads the page. It doesn't start mid-scroll, inside an open sheet or dialog, or in a scrolled inner list, doesn't fight the timeline's infinite scroll (which loads older entries at the bottom), and is off in a normal browser tab (its own pull-to-refresh stays). Respect reduced motion for the indicator.

**Acceptance criteria.**

- [ ] Component test: in standalone mode, a pull from the top past the threshold reloads (a stubbed reload); a short pull or one starting scrolled down doesn't.
- [ ] Component test: outside standalone mode nothing is attached; with a dialog open a pull doesn't reload.
- [ ] Existing frame tests pass.

## Slice 121: Marketing meta descriptions call Caretook the shared care journal, like the hero (B-1070)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/marketing.md · Tests: unit

**Problem.** The hero says "A shared care journal, made by caregivers who've been there." (B-855), but four meta descriptions still say "the free care notebook for families". Decided for the user (ask a474, they can veto): "the free shared care journal".

**Build.** In `routes/marketing/home/content.ts`, `features/content.ts`, `about/content.ts` and `faq/content.ts`, replace "the free care notebook for families" with "the free shared care journal", rewording the rest of each line only where it then repeats "shared" (home's "a shared place to keep track…"). Keep each description's length about the same. Update `routes/marketing/site/meta.test.ts` so it checks structure (each page has a description of a sane length naming Caretook), not the phrase word for word.

**Acceptance criteria.**

- [ ] No marketing page's meta description says "care notebook".
- [ ] Unit test: `site/meta.test.ts` passes, checking structure rather than the old phrase.

## Wave 26 (written 2026-11-29 by the orchestrator, from the triaged fixes-ui items)

No migration, no dependency. One slice. B-1121 (Jot in the marketing copy) and B-1124 (dark tab bar glass) wait for jot to land in dev.

## Slice 122: Todo tick Undo uses the shared toast (B-1052)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md, docs/domain/todos.md · Tests: component

**Problem.** Ticking a todo done shows its Undo inline in the page (a "Done: … Undo" line under the list, `components/todos/TodoUndoStatus.tsx`), not in the shared toast overlay other done actions use (B-669, `toast({ message, … })` in `components/ui/toastQueue.ts`). The user: "they sould appear in a small overlay".

**Build.** Make `useTodoTick` / `lib/todos/todoUndo.ts` show the tick's Undo through the shared `toast()`, then remove `TodoUndoStatus` and its uses (todos, planner route and `UpcomingList`, timeline `EasyTodos`, entry `EntryTodos`, todo page `TodoCompletion` and `TodoSubtasks`, `LinkedTodos`). Keep B-192: several quick ticks share one toast whose Undo covers all of them ("Done: 3 to-dos · Undo"), replacing the earlier toast rather than stacking. Keep the screen-reader announcement (the toast region's own, if it announces). Don't edit `components/ui/ToastView.tsx` or `Toast.tsx` (jot's hot files); use the queue's public API. B-1050 (ask before marking the parent done) builds on this later: don't do it here.

**Acceptance criteria.**

- [ ] Component test: ticking a todo shows a toast with the todo's name and an Undo action; Undo un-ticks it.
- [ ] Component test: three quick ticks show one toast ("Done: 3 to-dos") whose Undo restores all three.
- [ ] No inline "Done: … Undo" line remains in the page; `TodoUndoStatus` is gone.

## Wave 27 (written 2026-11-29 by the orchestrator, from the triaged fixes-ui items)

No migration, no dependency. Jot has landed and marketing-4 is done, so B-1121 and B-1124 are free to run.

## Slice 123: The marketing copy names quick entry Jot (B-1121)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/marketing.md, docs/domain/assistant.md · Tests: unit

**Problem.** The app calls quick entry Jot (B-1083, `JOT` in `components/quick-entry/quickEntryCopy.ts`), but the marketing pages don't: the features page's quick-entry section ("Log it in seconds, typed or spoken") and the home page's "type it in one line" never say Jot.

**Build.** In `routes/marketing/features/content.ts`, the `quick-entry` section names Jot (its heading or first paragraph, and where it fits the points), e.g. "Jot it down in seconds, typed or spoken" and "…tap Jot and type it…". In `routes/marketing/home/content.ts`, the timeline item's "or type it in one line" names Jot ("or jot it in one line with Jot"). Keep the section `id` and icon, the rest of the wording, and each line's length about the same. Leave the app's own copy alone. Tests check structure, never the prose word for word.

**Acceptance criteria.**

- [ ] The features page's quick-entry section and the home page's timeline item each name Jot.
- [ ] Unit test: `features/content.test.ts` still passes (section order unchanged); add a check that the `quick-entry` section mentions Jot, if a structural one fits.

## Wave 28 (written 2026-11-29 by the orchestrator, from the triaged fixes-ui items)

No migration, no dependency. Three slices. B-1127 (fixes-perf: Jot's window and field render on the first tap) is in dev and synced in, so the field exists within the tap. 125 waits for 124: both change the Jot window (`QuickEntrySheet`, its opener and the centred `Sheet`).

## Slice 124: The Jot window stays whole when the keyboard opens in the installed app (B-1126)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md, docs/domain/app-shell.md, docs/domain/assistant.md · Tests: component · Check: apps/web/app/components/ui/sheetKeyboard.browser.test.tsx (new)

**Problem.** In the installed PWA (display-mode standalone) on iPhone, focusing Jot's field opens the keyboard and the whole centred Jot window shifts up so its top (the field's top edge) is clipped under the status bar. Safari in a tab is fine. Likely the centred placement (`Sheet` `placement="center"`) and `useKeyboardInset` (`lib/app-shell/keyboard.ts`) lifting it by the keyboard's height while iOS standalone also scrolls or resizes the layout viewport, so the lift is counted twice, or the window's top isn't bounded by the safe area.

**Build.** Find the cause (log the visual viewport's `height`, `offsetTop` and `window.innerHeight` in a standalone-like test, or reason from the code) and fix it in the shared centred sheet or the keyboard inset, not with a Jot-only patch, so every centred sheet benefits. With the keyboard open, the window sits in the visible area above the keyboard and below the top safe-area inset (`env(safe-area-inset-top)`), its top never above it; if it can't fit, it shrinks (its body scrolls), it doesn't slide up. Keep the browser-tab behaviour, the tab bar's keyboard hiding (B-664) and the toasts' lift as they are. Write the cause in a comment where the fix is.

**Acceptance criteria.**

- [ ] Component test: with a simulated keyboard (a visual viewport shorter than the layout, with an `offsetTop` as iOS standalone gives), the centred sheet's top is at or below the top inset and its bottom above the keyboard.
- [ ] Component test: a window taller than the space left scrolls inside rather than moving above the top.
- [ ] Existing `tabBarKeyboard`, `quickEntrySheet` and sheet tests pass.

## Slice 125: Jot focuses its field on open so the keyboard comes up at once (B-1128)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/assistant.md · Tests: component · Blocked by: 129 · Check: apps/web/app/components/quick-entry/quickEntryTapFocus.browser.test.tsx (new)

**Blocked by:** slice 129 (which follows 124).

**Problem.** The user: "need to focus on input box on open so user can immediately start typing." Opening Jot (the tab bar's `JotButton`, the header's, the timeline's) focuses the box through `focusWhenThere` (`useQuickEntryShortcut.ts`), which waits a `requestAnimationFrame`; iOS raises the keyboard only for a `focus()` inside the tap's own handler, so on a phone the field is focused late or without a keyboard.

**Build.** Focus synchronously in the tap: each opener's click handler opens the sheet and focuses the field in the same handler (`flushSync` the open so the field exists, or, if the sheet can't mount synchronously, focus a hidden off-screen text field in the handler and move focus to the box once it mounts, a known iOS keyboard trick; pick one and say why in a comment). One shared open-and-focus path for every opener (`openQuickEntry` or a helper beside it), not a fix per button. Keep `/` and Cmd/Ctrl+K working (keys need no tap; `focusWhenThere` may stay for them) and keep the tips panel's rule (B-1071's "the user's own focus") as it is.

**Acceptance criteria.**

- [ ] Component test: clicking the Jot button leaves the box as `document.activeElement` by the end of the click handler (checked synchronously after the click, no waiting).
- [ ] Component test: the shortcut keys still open Jot with the box focused.
- [ ] Existing `quickEntrySheet`, `quickEntryFirstOpen`, `tabBarJot` and `quickEntryShortcut` tests pass.

## Slice 126: Pull to refresh shows its spinner at the top of the screen, on the primary colour (B-1136)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/app-shell.md · Tests: component · Check: apps/web/app/routes/app/layout/pullToRefresh.browser.test.tsx

**Problem.** The user: "the reload spinner on 'pull to refresh' should pin to the body so it appears above the fold. Also set body color and whatever else needs to be set to primary so pull shows some more color." Today the indicator (`routes/app/layout/PullToRefresh.tsx`, `usePullToRefresh.ts`, B-1047) is `fixed … top-16` and can sit out of view during the pull; what shows behind the pulled page is the plain base colour.

**Build.** Pin the indicator to the top of the viewport (below the top safe-area inset, above the header), following the pull, so it is visible from the first pixels of the pull. While pulling (and refreshing), what shows above the pulled page is the theme's `primary` (the body or `html` background during the pull, with the spinner in `primary-content` on it), in both themes, and goes back to normal when the pull ends or is cancelled. Use daisyUI tokens, not raw colours; no change outside standalone mode; respect reduced motion as now.

**Acceptance criteria.**

- [ ] Component test: during a pull the indicator is in view at the top (its position doesn't depend on scroll) and the pull surface uses the primary colour; after release or cancel the background is back to normal.
- [ ] Existing `pullToRefresh` tests pass.

Added to wave 28 on the user's word (2026-11-29, relayed by the backlog session): B-1138 and B-1139, slices 127 and 128. 128 waits for 124: the toast region's lift reads `useKeyboardInset`, which 124 may change.

## Slice 127: The top header stays on screen while scrolling and shrinks a little (B-1138)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/app-shell.md, docs/domain/timeline.md · Tests: component · Check: apps/web/app/routes/app/layout/headerSticky.browser.test.tsx (new)

**Problem.** The user: "I'd like the top nav header to be sticky on scroll, but to shrink down a bit with pretty motion when the user starts scrolling. Obviously timeline headers will need to adjust. I don't want users to lose access to search and their menus while scrolling." Today the `/app` frame's header (`routes/app/layout/route.tsx`, the `navbar h-16` `<header>`) scrolls away with the page, and the Timeline's day headers (`routes/app/groups/timeline/DayHeader.tsx`) stick at `top-0`.

**Build.** Make the frame's header sticky at the top. Once the page has scrolled past a few pixels it shrinks (e.g. `h-16` to about `h-12`, with smaller padding and logo; search, the group menu and the account menu stay visible and tappable at 44px targets) with a short transition, and grows back at the top; no transition under `prefers-reduced-motion`. Read the scroll with a small hook beside the layout (passive listener or an `IntersectionObserver` sentinel, no layout thrash) and expose the header's current height as a CSS variable on the frame (e.g. `--app-header-h`) so the Timeline's sticky day headers sit under it (`top: var(--app-header-h)`) and anything else sticking at `top-0` inside `/app` can follow. Leave the top safe-area inset (B-325, held with Capacitor) alone. Don't change `PullToRefresh.tsx` (slice 126) or the easy frame's own header beyond what sticking needs.

**Acceptance criteria.**

- [ ] Component test: scrolled down, the header is still in view at the top and has its compact height; scrolled back to the top, it has its full height.
- [ ] Component test: search and the menus can be opened while scrolled down.
- [ ] Component test: a Timeline day header sticks just under the header (its top equals the header's bottom), not under it.
- [ ] Existing `headerFit`, `frame` and `timelineHeader` tests pass.

## Slice 128: The new-version Reload prompt sits at the bottom, where toasts belong (B-1139)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md, docs/domain/app-shell.md · Tests: component · Blocked by: 124 · Check: apps/web/app/routes/app/layout/updateNotice.browser.test.tsx

**Blocked by:** slice 124.

**Problem.** The user: "the new version reload prompt is way too high up on all screen sizes." It is a toast with no time limit (`routes/app/layout/useUpdateNotice.ts`, from `lib/app-shell/serviceWorkerRegister.ts`), placed by the shared toast region (`components/ui/ToastView.tsx`, `[data-toast-region]` in `app.css`: bottom, centred, above the tab bar and the keyboard).

**Build.** Find why it sits high (the region's bottom offset counting the tab bar or keyboard when there is none, a stale `--toast-keyboard`, or the update toast placed apart from the others) and fix it where the cause is, so every toast sits just above the tab bar on phones and near the bottom edge on wider screens (a small gap, plus the bottom safe-area inset). If the cause is in the shared region, every toast benefits; keep the lift above the keyboard and the tab bar as it is when they show. Write the cause in a comment where the fix is.

**Acceptance criteria.**

- [ ] Component test: at a phone width with the tab bar, the update toast's bottom is just above the tab bar's top (within a small gap); at a desktop width with no tab bar, near the viewport's bottom.
- [ ] Existing `updateNotice` and toast tests pass.

Added to wave 28 on the user's word (2026-11-29, relayed by the backlog session): B-1140, slice 129, after 124 and before 125 (125 now waits for 129: focusing in the tap needs the window and field there without waiting).

## Slice 129: Jot opens at once on the first tap (B-1140)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/assistant.md, docs/domain/sync.md · Tests: component · Blocked by: 124 · Check: apps/web/app/components/quick-entry/quickEntryFirstOpen.browser.test.tsx

**Blocked by:** slice 124.

**Problem.** The user: "jot open time on initial click is still way too slow." B-1127 (fixes-perf, 859711b98) deferred the suggestions until after the paint, but the first open is still slow. `QuickEntrySheet` is imported eagerly in `routes/app/groups/layout/route.tsx`, so the wait is likely not a chunk fetch but work on open: the box's data (`useQuickEntryData`, `useQuickEntryPasses`, `useQuickEntrySuggestions`, the local database queries they run), the parser or cards (`quickEntryCards.ts`), the `Sheet` mounting, or a lazy piece inside them.

**Build.** Measure first: in a component test or with `performance.mark`/`measure` around the tap, find what the first open waits on (chunk fetch, parser, which local queries, the sheet's mount) and write what you found in the hand-off. Then make the window and its field paint in the tap's frame with nothing awaited: preload or warm what it needs when the group layout is idle (`requestIdleCallback`, with a timeout fallback) or on the opener's `pointerdown`, keep the sheet's shell mounted or cheap to mount, and let data-backed parts (suggestions, completions, med times) fill in after the paint without moving the field. One shared path for every opener. Don't change how focus is set (slice 125 does that) beyond keeping the field rendered on open.

**Acceptance criteria.**

- [ ] Component test: on the first open the field is in the DOM and visible in the same task as the click (no awaited promise before it renders).
- [ ] Component test: the work found to block the first open now runs before the tap (on idle or pointerdown) or after the paint; a test pins it (e.g. the warm-up was called before the click, or the slow query resolves after the field shows).
- [ ] Existing `quickEntrySheet`, `quickEntryFirstOpen` and `tabBarJot` tests pass.

## Wave 29 (written 2026-11-29 by the orchestrator, from the triaged fixes-ui items)

Slices 130, 131 (131 added 2026-11-29 on the backlog session's relay: B-1144 blocks the staging candidate).

## Slice 130: The /app header's buttons are 44px tap targets (B-1143)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md, docs/domain/app-shell.md · Tests: component · Check: apps/web/app/routes/app/layout/headerFit.browser.test.tsx

**Problem.** From slice 127 (B-1138): the `/app` frame's header buttons (search's `IconButton`, the `GroupMenu` trigger, the `UserMenu` trigger, in `routes/app/layout/`) are 32px tall, under the 44px tap target. They keep that size when the header is compact, so enlarging them changes the layout `headerFit` covers.

**Build.** Give the three header controls a 44px hit area at full and compact height. Prefer growing the hit area without growing the look (a 44px box around the 32px visual, or a `::before` hit area, through the shared `IconButton` and menu-trigger primitives in `ui/` rather than one-off classes in the header) so the header keeps its height and its fit at 320, 375 and 640px; neighbours keep room between hit areas (no overlap). If the shared primitive gains an option, use it for the header only and say so in its comment. Don't change the header's sticky or compact behaviour (slice 127), the sync indicator, or `PullToRefresh.tsx`.

**Acceptance criteria.**

- [ ] Component test: search, the group menu trigger and the account menu trigger each have a hit area at least 44×44px, at full height and compact.
- [ ] Component test: the hit areas don't overlap each other, and the header still fits at 320px without wrapping or horizontal scroll.
- [ ] Existing `headerFit`, `headerSticky`, `frame` and `groupMenuPeriod` tests pass.

## Slice 131: Tapping a Timeline row's link lands while the header shrinks (B-1144)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/app-shell.md, docs/domain/timeline.md · Tests: component, browser · Check: apps/web/app/routes/app/layout/headerSticky.browser.test.tsx

**Problem.** The staging candidate rc/20261129-1733 (PR #433, run 46290295908) braked: `check:session-end` timed out in `page.waitForURL` at `scripts/browser-checks/session-end.spec.mjs:244`, right after `kindFilter.click()`, then passed on the rerun. Wave 28 made the `/app` header fixed and compact past `APP_HEADER.compactPast` (slice 127, B-1138: `useScrolledDown`, `--app-header-h`, the Timeline's sticky `DayHeader` at `top: var(--app-header-h)`). Suspect: the click's scroll-into-view crosses the compact threshold, so the header (and the sticky day header under it) changes height and moves while the tap is in flight, and the click lands on the header or day header instead of the link. An earlier fix on this step was B-1054.

**Build.** Confirm the cause first (reproduce under load or with slowed animation: scroll the row into view the way Playwright does and see what is under the pointer during the transition); write what you found in the hand-off. If it is the header, fix the app, not only the test: content under a tap must not move or be covered when the header compacts (e.g. sticky things below the header don't animate their `top`; scroll-into-view and `scroll-padding-top` account for the full header height so a scrolled-to row is never under the header; the compact switch has hysteresis so a scroll ending near the threshold doesn't flip it back and forth). Keep slice 127's look (sticky, shrinks with motion, none under reduced motion) and slice 130's hit areas. If the cause is elsewhere, fix that and say so. Touch the browser check only to remove a race the app can't own, and say why.

**Acceptance criteria.**

- [ ] Hand-off says what was under the pointer when the click missed, and why.
- [ ] Component test: a Timeline row's link scrolled into view across the compact threshold and tapped navigates (the element at the tap point is the link, before and after the header's transition).
- [ ] Component test: scrolling to just past the threshold and back by a pixel or two doesn't toggle compact each time (if hysteresis is the fix).
- [ ] `risa browser session-end` passes 5 times in a row under `caffeinate -i`.
- [ ] Existing `headerSticky`, `headerFit`, `frame` and `timelineHeader` tests pass.

## Wave 30 (written 2026-11-29 by the orchestrator, from the triaged fixes-ui items)

Slices 132, 133. Staging stays held until both are in dev (the user's word in _Status_).

## Slice 132: Timeline rows put the ⋯ above the avatar in both looks (B-1145)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md · Tests: component · Check: apps/web/app/components/entry/

**Problem.** The user (2026-11-29): "why is the ... menu to the left of the user avatar on condensed and above on full view of the timeline? it should be above on both and they should share a component". Today `apps/web/app/components/entry/layout.ts`'s `ASIDE_CLASS` stacks the ⋯ over the avatar in Full and puts them side by side on the first text line in Condensed (B-1085), and `TimelineEntryRow.tsx` (B-1015) and the pass log rows (B-1084) use it.

**Build.** One shared aside component in `components/entry/` (the ⋯ menu above the author's avatar, one column) used by both looks of `TimelineEntryRow` and by the pass log rows, replacing `ASIDE_CLASS[look]` (drop it, or keep only what the one component needs). Condensed stays compact: the ⋯ keeps its 44px tap area (hit area, as B-1143 did for the header: `hitArea` or the existing pattern) without making the condensed row taller than the stack needs; the ⋯ lines up with the row's first text line and the kind icon. Update the doc comments in `layout.ts` and `TimelineEntryRow.tsx` to the new rule; say in the hand-off what the area docs (components, timeline) should now say (the orchestrator folds it in).

**Acceptance criteria.**

- [ ] Both looks render the ⋯ above the author's avatar, from one shared component (a test asserts the order and that both looks and the pass log use it).
- [ ] The ⋯'s tap area is at least 44×44 in both looks, and it doesn't overlap the avatar's.
- [ ] The Condensed row's height grows by no more than the stacked aside needs (say the before and after heights in the hand-off).
- [ ] Existing `TimelineEntryRow`, pass log and timeline tests pass (update those that pinned side by side).

## Slice 133: Sheet titles and Close sit in the top padding (B-1147)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md · Tests: component · Check: apps/web/app/components/ui/sheetPlacement.browser.test.tsx

**Problem.** The user (2026-11-29): the Jot dialog's label and close X should sit in the modal's top padding, so the 'Jot down what happened' box looks evenly centered in the modal (equal space on every side) when the dialog is just that box. The header row is the shared `Sheet`'s (`apps/web/app/components/ui/Sheet.tsx`, the `mb-1 flex … justify-between` row with `Heading` and the Close `IconButton`); Jot (`components/quick-entry/QuickEntrySheet.tsx`) uses it with `placement="center"`.

**Build.** In the shared `Sheet` (so every sheet and modal gets it, both placements unless one has a reason, written in the code): the title and Close row sits inside the panel's top padding rather than below it, so the content's space from the panel edge is the same on the top as on the sides and bottom. Keep the Close button's 44px tap area (B-1143) and the heading's readable size; don't let the row overlap content. Don't change Jot's own markup unless it adds its own extra padding that breaks the even spacing.

**Acceptance criteria.**

- [ ] Component test: in a centred `Sheet` whose only child is one box, the box's top, left, right and bottom gaps to the panel edge are equal (within 1px), with the title and Close still visible above it.
- [ ] Close's tap area is still at least 44×44; the title row doesn't overlap the content.
- [ ] The same in a bottom (`placement` default) sheet, or the code says why it differs.
- [ ] Existing `Sheet`, `sheetPlacement`, `sheetKeyboard` and `quickEntrySheet` tests pass.

## Wave 31 (written 2026-11-29 by the orchestrator, from the triaged fixes-ui items)

Slices 134, 135, 136.

## Slice 134: Booklet contacts: Call first and Care team are the two columns (B-1150)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/booklet.md · Tests: component · Check: apps/web/app/routes/app/groups/booklet/contactsPage.browser.test.tsx

**Problem.** The user (2026-11-29): on the care booklet's contacts page, 'Call first' and 'Care team' should sit side by side, Call first the left column and Care team the right, each list one column reading down; today each list splits into two columns of its own, which is hard to read. The page is `apps/web/app/routes/app/groups/booklet/pages/contacts.tsx` (its `LIST` grid is `sm:`/`print:grid-cols-2` per list).

**Build.** Make the two lists the columns: from `sm` and in print, Call first on the left and Care team on the right, each a single column reading down; on a phone, stacked (Call first above Care team). Keep each card's look; a list that is empty or missing still lays out without leaving a gap that misleads (the other list may take the width, or the column stays with its empty state: pick the one the page already uses for an empty list).

**Acceptance criteria.**

- [ ] Component test: at a `sm`+ width, the Call first list's left edge is left of the Care team list's, their tops line up, and within each list every card shares one left edge (one column).
- [ ] At a phone width, Care team sits below Call first.
- [ ] Print CSS gives the same two columns (a test on the print classes, or a print-media check if the harness has one).
- [ ] Existing booklet tests pass.

## Slice 135: Viewers see no Jot tab or button (B-1153)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/app-shell.md, docs/domain/assistant.md · Tests: component · Check: apps/web/app/routes/app/layout/tabBarJot.browser.test.tsx

**Problem.** The user (2026-11-29): 'We need to hide Jot from Viewers in the mobile footer nav and the icon on desktop/tablet'; the desktop and tablet one is the fixed button at the bottom right ('there is no jot icon in the header'). Today a Viewer sees them and gets the reader refusal. Easy viewers already skip the nav bar and the fixed button: nothing needed there. Code: `apps/web/app/routes/app/layout/JotButton.tsx`, `SectionNav.tsx`, `route.tsx`; `useOfferQuickEntry` (`canLog`).

**Build.** For a member who can't log (the Viewer role), hide the phone tab bar's Jot tab and the fixed bottom-right Jot button, and turn off its `/` and Cmd/Ctrl+K shortcuts, gated on the existing `canLog` (people who can't act see no controls). The tab bar still lays out evenly without the Jot slot. `READER_REFUSAL` stays for any other way in. Don't change what members who can log see.

**Acceptance criteria.**

- [ ] Component test: as a Viewer, the tab bar has no Jot tab, its remaining tabs fill the bar evenly, and no fixed Jot button renders at a tablet or desktop width.
- [ ] As a Viewer, `/` and Cmd/Ctrl+K don't open Jot.
- [ ] As a Caretaker, the Jot tab, the fixed button and both shortcuts work as before.
- [ ] Existing `tabBarJot`, `tabBarKeyboard`, `frame` and quick-entry tests pass.

## Slice 136: Pull to refresh moves the whole frame (B-1154)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/app-shell.md · Tests: component · Check: apps/web/app/routes/app/layout/pullToRefresh.browser.test.tsx

**Problem.** The user (2026-11-29): 'on pull to refresh, the header nav and footer nav on mobile stay fixed and it looks bad.' The frame should move as one with the pull. Follows B-1136 (spinner pinned at the top, primary colour behind the pull). Code: `apps/web/app/routes/app/layout/PullToRefresh.tsx`, `usePullToRefresh.ts`; the fixed header (`--app-header-h`, B-1138) and the phone tab bar.

**Build.** While the page is pulled (phones, standalone only, as today), the fixed header and the phone tab bar translate down with the content by the same pull distance, and spring back with it on release or refresh; the spinner stays in the revealed space above the header. Use transforms only (no layout shift), honour reduced motion as the hook already does, and leave the header's shrink-on-scroll (B-1138) and the keyboard-hidden tab bar (B-664) working. Say in the hand-off how it looks, for the user's eye.

**Acceptance criteria.**

- [ ] Component test: mid-pull, the header, the content and the tab bar are all moved down by the same distance (within 1px); after release they're back at rest.
- [ ] The spinner sits above the header in the revealed space, not under it.
- [ ] Off standalone or with no pull, nothing moves; reduced motion behaves as before.
- [ ] Existing `pullToRefresh`, `headerSticky`, `frame` and `tabBarKeyboard` tests pass.

## Wave 32 (written 2026-11-29 by the orchestrator, from the triaged fixes-ui items)

Slices 137, 138, 139, 140. All four run at once; no migration, no new dependency. B-1157 waits (onboarding-3's hot files). Each slice keeps out of `routes/app/groups/timeline/` and `routes/app/groups/layout/`.

## Slice 137: Tabs match the phone footer nav (B-1168)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md · Tests: component · Check: apps/web/app/components/ui/TabNav.browser.test.tsx

**Problem.** The user (2026-11-29) asked for the tabs to match the phone footer nav, and approved option A of a mockup ("A is the way"; "Build it as is" on pass 3). Mockup: `/Users/bo/git/caretook/caretook.com/.local/tabs-redesign/pass-1.html` (gitignored; read it by that path, and go by its first section, pass 3). The full approval trail is in `risa backlog show B-1168`.

**Build.** In `components/ui/tabLook.tsx` where possible, with `TabNav` and `FormTabs`, so all the places follow: a 48px, fully rounded bar with a 2px edge, the solid `--tab-bar-surface` (no glass, no blur) and the footer nav's shadow. The current tab is a pill inset 4px that slides (`--motion`; no slide under reduced motion): the accent's soft fill where a section passes one, else `--nav-current-fill` (sign-in, forms, Easy roles). **Selected text and icon are black in light (base-content) and white in dark on every tab bar, accented or not; only the pill carries colour.** This replaces every earlier ink line in the item (no accent ink, no primary, no `--nav-current-ink`). Reuse the footer nav's variables and, where it fits, its pill mechanism (`TabBar` in `routes/app/layout/SectionNav.tsx`). Keep labels, counts, markers, sideways scroll (the pill scrolls with its tab, and `keepTabInView` still finds the tab), the focus ring, 44px targets and print. Full width with equal tabs on phones, fit to its tabs from `sm`. Update the comments this reverses. Docs are folded in by the orchestrator.

**Acceptance criteria.**

- [ ] Component tests: the current tab's pill is inset 4px in the bar, moves to another tab when it becomes current, scrolls with its tab, and has no transition under reduced motion, for `TabNav` and `FormTabs`.
- [ ] Contrast test in both themes: selected text is base-content in light and white in dark, with and without an accent, and reads on the pill at 4.5:1 or more.
- [ ] Tabs stay 44px or taller; existing TabNav, FormTabs, gallery, sign-in and section tests pass (update only those that assert the old look).
- [ ] The mockup was never checked rendered: check the built tabs on `/dev/ui` (the gallery browser test, or a rendered capture) in both themes, and say in the hand-off what you saw.

## Slice 138: The locked sign-in says it's locked (B-1161)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/auth.md · Tests: unit | component · Check: apps/web/app/routes/sign-in.browser.test.tsx

**Problem.** Better Auth's two-factor lock answers 429 with code `ACCOUNT_TEMPORARILY_LOCKED` and lasts 15 minutes, but the sign-in's two-factor step shows `requestFailure`'s generic rate-limit text ("Wait a minute, then try again").

**Build.** A message of its own in `apps/web/app/lib/auth/authMessages.ts` for that code, told before the generic 429, in plain words: too many wrong codes, wait 15 minutes and try again. Confirm the code and the duration in the installed Better Auth and `packages/auth` (read only: don't edit `packages/auth`, fixes-bug's hot area). Don't name the account or say whether it exists. The other callers of `requestFailure` follow if they can meet the code; a plain 429 keeps today's text.

**Acceptance criteria.**

- [ ] Unit test (`authMessages.test.ts`): the code gives the new message, another 429 the old one.
- [ ] Component test: the sign-in's two-factor step shows the new message when the server answers with the lock.

## Slice 139: One 'Unselect all' / 'Select all' on the booklet's page picker (B-1171)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/booklet.md · Tests: component · Check: apps/web/app/routes/app/groups/booklet/booklet.browser.test.tsx

**Problem.** The user (2026-11-29): 'also need an "unselect all" that tuns into "select all" option on the pages to print selector'.

**Build.** In `routes/app/groups/booklet/route.tsx`, one button in the 'Pages to print' checklist: it reads 'Unselect all' while any page is ticked and 'Select all' only when none is (the user, 2026-11-29). It goes through the same `asked` ref and replace navigation as `tick`, so a quick tick before or after it still counts. Reuse a shared select-all control if there is one, else the shared `Button`.

**Acceptance criteria.**

- [ ] Component test: with all or some ticked it reads 'Unselect all' and a press unticks every page (and `?pages=` says so); with none it reads 'Select all' and a press ticks every page; ticking one page by hand turns it back to 'Unselect all'.
- [ ] Component test: a tick made right after the button, before its navigation commits, isn't lost.
- [ ] The button doesn't print.

## Slice 140: Print pages link to the care booklet (B-1172)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/booklet.md, docs/domain/medications.md, docs/domain/profiles.md · Tests: component · Check: apps/web/app/routes/app/groups/medications/print/print.browser.test.tsx

**Problem.** The user (2026-11-29): 'all individual print pages should have a link to the "print care booklet" screen.' Scope (the user): 'Only the three pages'.

**Build.** One shared control, on `medications/print/route.tsx` (list), `medications/print/week/route.tsx` (chart) and `profile/print/route.tsx` (emergency sheet): a link to `appUrls.booklet(groupId)` named 'Print care booklet', beside the page's Print, never printed. Share it with `ProfileHeader`'s `PrintLink` if that fits (that one shows 'Print'; its look doesn't change). It must fit at phone width beside Back and Print without sideways scroll. Entries' own Print, and staff access codes, stay as they are.

**Acceptance criteria.**

- [ ] Component test per route: the link shows with that name and the booklet's URL, and is in a `print:hidden` part.
- [ ] Component test: no sideways overflow at phone width on the three pages.

## Wave 33 (written 2026-11-29 by the orchestrator, from the triaged fixes-ui items)

Slices 141, 142, 143. All three run at once; no migration, no new dependency, and none shares a file with another.

## Slice 141: Viewers see no 'Add an entry' on the empty Today (B-1157)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md · Tests: component · Check: apps/web/app/routes/app/groups/timeline/timelineHeader.browser.test.tsx

**Problem.** The empty Today's 'Add an entry' opens Jot, which refuses a reader. People who can't act see no controls.

**Build.** In `routes/app/groups/timeline/route.tsx` (and whichever component passes `onAddEntry` down), pass `onAddEntry` only when the group's `canLog` holds, the rule B-1153 used to hide Jot. The empty line and its mark stay for everyone. Check the list's other empty states for the same button. Don't edit `components/quick-entry/`.

**Acceptance criteria.**

- [ ] Component test: a Viewer with nothing today sees the line and no 'Add an entry'; a Caretaker sees it and it opens Jot.
- [ ] Existing `timelineHeader`, `timelineWelcome`, `sectionEmptyStates` and `quickEntryTapFocus` tests pass.

## Slice 142: Condensed provider rows get a second row (B-1179)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/providers.md, docs/domain/tags.md · Tests: component · Check: apps/web/app/components/providers/providerCard.browser.test.tsx

**Problem.** The user (2026-11-29, with a phone screenshot of the Condensed Providers list): 'The provider entries need a second row for all of the tags and icons'. The names were cut to 'Dr. ...' and 'Westside Famil...'.

**Build.** In the condensed branch of `components/providers/ProviderCard.tsx` only, so every caller follows (check each: `ProviderListItem`, `MedicationProviders`, `TodoLinks`, `TagItems`, `ProviderResultItem`). Row 1: the type icon, the name and the specialty, full width. Row 2, aligned under the name: the Primary or Past badge, the tags (`QuickTags`), and at its end Add tag and the contact action(s). Two rows at every width, so there is one layout; a row with nothing for row 2 (a viewer, no tags, badge or contact) stays one line, with no empty gap. Keep 44px targets, the stretched name link with everything that acts above it, the label line, `trailing` (a link's Remove), removed rows and `ROW_CHIPS`. The full look doesn't change, and medication rows aren't asked for. `QuickTags` can render nothing for a viewer: find out from its own rule, don't copy it. Update the comments that say 'one dense line' here and in `ProviderListItem`; docs are folded in by the orchestrator.

**Acceptance criteria.**

- [ ] Component test at phone width: a long name has the room row 2 took from it (badge, tags and actions sit below it, aligned under the name).
- [ ] Component test: a row with nothing for row 2 is one line; a removed row and a row with `label` and `trailing` keep theirs.
- [ ] Component test: the row's own targets are 44px and act without opening the provider; no sideways overflow at phone width.
- [ ] Existing provider, tag, todo link, search and medication page tests pass (update only those that assert the one line).

## Slice 143: The tabs' plain count badge reads at 4.5:1 (B-1182)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md · Tests: component · Check: apps/web/app/components/ui/TabNav.browser.test.tsx

**Problem.** With no accent passed, `TabContent`'s count badge (`badge-primary` in `components/ui/tabLook.tsx`) is 4.13:1 in dark; it wants 4.5:1. The contrast test asserts only accented bars.

**Build.** Give the badge readable text in both themes from what the kit already has: `badgeClass.ts` pairs `badge-primary` with `text-primary-ink`. Use that shared tone if it measures 4.5:1 or more in both themes, rather than a new colour. Accented badges and the tabs' look (wave 32, approved by the user) stay as they are.

**Acceptance criteria.**

- [ ] Contrast test: the plain count badge's text on its own background is 4.5:1 or more in light and dark, for `TabNav` and `FormTabs` where it takes a count.
- [ ] Existing TabNav, FormTabs and gallery tests pass.

## Wave 34 (written 2026-11-29 by the orchestrator, from the triaged fixes-ui items)

Every slice: no migration, no dependency, and no edits under `apps/web/app/routes/marketing/layout/`, `apps/web/app/routes/account/` or `apps/web/app/routes/app/groups/medications/edit/` (fixes-bug is running). B-1213 (the waitlist scroll) waits for fixes-bug's header to land.

## Slice 144: Primary used as text reads at 4.5:1 (B-1210)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md · Tests: component

**Problem.** In dark, the feeling tiles' checked text (`CHOICE_TILE`, `FeelingFields.tsx`) measures 2.95:1: `btn-outline` leaves the fill transparent, so the text is primary on a card. Other `link-primary` and `text-primary` text was never measured.

**Build.** Measure first (both themes, on the surface each sits on), then fix only what is under 4.5:1 and is text, with the kit's existing `text-primary-ink` (the shared `LINK` for an inline link), no new colour and no theme change. Known uses: `CHOICE_TILE`, ComboBox's Create row, the links in `routes/app/settings/account/` (`TwoFactorCard`, `PasswordCard`, `route.tsx`), `routes/app/groups/settings/details/` and `settings/assistants/`, and marketing's `sections/`. Icons need 3:1 and stay as they are. A checked tile must still look chosen without relying on the text's colour alone; if 4.5:1 can't be had there without changing the tile's look, stop and say so in the hand-off. Leave `MarketingHeader`'s active link, and say what it measures. Look at `CHOICE_BUTTON` too.

**Acceptance criteria.**

- [ ] Contrast test: a checked feeling tile's text is 4.5:1 or more in light and dark, in the state the radio is really checked.
- [ ] Contrast test: `LINK` and ComboBox's Create row are 4.5:1 or more in both themes.
- [ ] The hand-off lists each use with its measured ratio before and after.

## Slice 145: A Jot card on the home page (B-1211)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/marketing.md · Tests: component

**Problem.** The home page's _What Caretook helps with_ grid has five cards, an odd number in two columns, and Jot is only a clause in the timeline card. The user, 2026-11-29: "Odd numbers irritate me on desktop"; on the copy, "A sounds good"; on the planner title, 'your pick works'.

**Build.** In `routes/marketing/home/content.ts` (`helps.items`), the copy word for word as approved:

- A sixth card, second, right after the timeline, icon `quickEntry`. Title: `Just jot it down`. Body: `Log entries in a few words, typed or spoken with the dictation already built into your phone. Jot "bp 130/85, gave metformin, pain 4 left knee" and Caretook sorts it into a reading, a dose and a symptom for you to check and save.`
- The timeline card's body: `Log what happened today: a symptom, a reading or a visit, in a few taps. Everyone in the family sees the same timeline, in order.`
- The planner card's title: `A planner you share` (body unchanged), and the features page's heading `A planner for what's coming up` becomes the same (`features/content.ts`; keep its `id`).

Check in the parser's own code and tests that Jot really reads that example into a reading, a dose and a symptom (metformin being in the group's list). If it doesn't, change nothing in the parser or the copy; stop and say so.

**Acceptance criteria.**

- [ ] Structure test: the grid has six items, an even count, with the `quickEntry` card second. No word-for-word copy assertions.
- [ ] Existing marketing, claims and SEO tests pass.

## Slice 146: Marketing says you delete your account yourself (B-1212)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/marketing.md · Tests: unit

**Problem.** Home, FAQ and About say to write to us to delete your account; self-service deletion (B-53) and download (B-52) are on dev.

**Build.** Read `DeleteAccountCard.tsx`, `useDeleteAccount.ts` and `accountDeletionService.ts` first: the copy says the same as the app does, and no more.

- Home (`home/content.ts`, promise 'Yours to delete'), word for word as shown to the user: `Delete your account and what's tied to it yourself, any time, in Settings. Records you added to a shared care group stay with the group.`
- FAQ (`faq/content.ts`, 'How do I delete my data?') and About (`about/content.ts`): the same, plainly. FAQ: Settings, Account; a care group only you are in goes too; records in shared groups stay, shown as added by "Former member"; the only owner of a shared group first makes someone else an owner or deletes the group. About stays one short clause.
- Don't promise that every trace is gone (B-1192, B-1203 are open).

The legal pages (privacy, terms, health-data-privacy) are not part of this (B-358): don't edit them. Slice 145 edits the same `home/content.ts`: touch only the promise item.

**Acceptance criteria.**

- [ ] Unit test (content): no home, FAQ or About string sends people to the contact page to delete an account; the FAQ answer names Settings. No word-for-word copy assertions.
- [ ] Existing marketing and claims tests pass.

## Wave 35 (written 2026-11-29 by the orchestrator, from the triaged fixes-ui items)

Every slice: no migration, no dependency, and no edits under fixes-bug's or code-health-7's hot files (`risa backlog prd list`). B-1217 (the checked feeling tile's look) is slice 149 when its skeptic decides it; slice 148 leaves `components/ui/styles.ts` to it.

## Slice 147: Join the waitlist scrolls to the form (B-1213)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/marketing.md · Tests: component

**Problem.** The user, 2026-11-29: "We need motion for page scroll on Join the waitlist click in header and hero. It is confusing when the jump is instant and you don't know it was actually a scroll." `MARKETING_LINKS.waitlist` is `/#waitlist`; `WaitlistBand` has `scroll-mt-20`; the header is sticky; React Router's `ScrollRestoration` does the hash scroll.

**Build.**

- On home, choosing Join the waitlist in the header or the hero scrolls smoothly to the form, clear of the sticky header. Instant under `prefers-reduced-motion`.
- From another page, the load of home isn't animated: it arrives at the form as today.
- Back and forward, a reload and `ScrollRestoration`'s saved positions behave as today; the jump links (`JumpLinks`, `LegalPage`) share the behaviour only if it comes free and their tests pass. Read the comments on hash `Link`s in `PageSections.tsx` and `LegalPage.tsx` first: no native `<a href="#…">`. No `scroll-behavior: smooth` that would reach `/app`.
- Keyboard focus is unchanged or better (the next Tab lands in the form's band). Choosing it twice in a row scrolls again.
- The header menu still closes at once when a link is chosen (`chosen` in `MarketingHeader`).
- One shared way for every waitlist link, not a copy per place.
- `MarketingHeader`'s active page link is 2.95:1 in dark (B-1210's slice): use `text-primary-ink`, in the bar and the menu panel.

**Acceptance criteria.**

- [ ] Component test: on home, the header's and the hero's link scroll smoothly to the form (an intermediate position is seen, or the smooth option is asserted where the scroll is called), and the form's top ends up below the header.
- [ ] Component test: under reduced motion the scroll is instant; from another page nothing animates.
- [ ] Contrast test: the active header link is 4.5:1 or more in both themes, in the bar and the panel.
- [ ] Existing marketing tests pass.

## Slice 148: Primary icons that carry meaning read at 3:1 in dark (B-1216)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md · Tests: component

**Problem.** In dark, `text-primary` icons are 2.56:1 on `bg-primary/15` (`MedicationIcon`, `DetailHeader`'s primary tone, `PassList`), 2.69 on `bg-primary/10` (marketing `ICON_TILE`) and 2.95 bare on base-100 (`EasyNow`, `EasyTodos`, `PeriodList`, the marketing aside in `PageSections.tsx`).

**Build.** Measure each in both themes on the surface it sits on, and note which carry meaning (no words beside them say the same). Then move every primary icon in this list to `text-primary-ink`, the decorative ones too, so one kind of icon keeps one look everywhere; no new colour, no theme change, and the tints stay. Where an icon's tone is shared, change the shared place. If a use already reaches 3:1 in both themes and stands alone, leave it and say so. Not in this slice: `MarketingHeader.tsx` (slice 147) and `components/ui/styles.ts` (slice 149).

**Acceptance criteria.**

- [ ] Contrast test: the `MedicationIcon`, `DetailHeader` primary, `PassList` and `ICON_TILE` icons are 3:1 or more on their own background in light and dark, and so is a bare one on base-100.
- [ ] The hand-off lists each use with its measured ratio before and after, in both themes, and whether it carries meaning.
- [ ] Existing tests and the gallery pass.

## Slice 149: The checked feeling tile is filled (B-1217)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md · Tests: component

**Problem.** In dark, easy mode's checked feeling tile (`CHOICE_TILE`, `FeelingFields.tsx`) is quieter than its unchecked neighbours: at rest its only cue besides the text is a primary edge at 2.95:1, against white edges.

**Build.** `assumed` (skeptic s164, ask a623; the user may veto): the checked tile is a solid primary fill in both themes, as the same job already looks elsewhere (`ChoiceGroup`'s `GRID_OPTION`, `Button`'s `pressed`). Its text and face take `primary-content`, so `has-checked:[--btn-rest-fg:var(--color-primary-ink)]` goes. `btn-outline` keeps a checked tile transparent: find how the fill wins at rest, hover, focus and active, with no new colour and no theme change. Unchecked tiles look as today.

**Acceptance criteria.**

- [ ] Contrast test: with the radio really checked, the tile's background is the primary fill (not transparent) and its text is 4.5:1 or more on it, in light and dark.
- [ ] Test: an unchecked tile's background and edge are unchanged.
- [ ] Existing FeelingFields, contrast and gallery tests pass (slice 144's contrast test on the checked tile now measures against the fill).
