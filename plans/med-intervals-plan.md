# Plan: Interval schedules for medications (med-intervals)

> Source PRD: [`plans/med-intervals-prd.md`](med-intervals-prd.md). User-story numbers (US) refer to it. Backlog item B-938. Topic `med-intervals`; interval Med times follow in `med-intervals-2`.

## Status

| Slice | Wave | State   | Merge into `prd/med-intervals` (slice commits) |
| ----- | ---- | ------- | ---------------------------------------------- |
| 1     | 1    | landed  | da2ae3b0d (95723c510, cda78f2aa)               |
| 2     | 2    | landed  | 5b2e4a21d (b8e17a440)                          |
| 3     | 3    | landed  | bf3b7b9c1 (5e1e31673, 86dbe1b01)               |
| 4     | 4    | merged  | a452f7dd1 (b6bdbc04b, cc81c1833)               |
| 5     | 4    | merged  | cffb7e819 (0a1dd6ac6, 8cd775052, d5b8e9b73)    |
| 8     | 4    | merged  | 4bbca2df9 (2edc92a0d, 8a9a39ac6)               |
| 6     | 5    | planned |                                                |
| 7     | 6    | planned |                                                |

**From the user:** (none yet)

**Landing mode:** run everything through (started run-through by the dispatcher, 2026-11-28).

**Now (2026-11-29):** **wave 4 merged** (slices 4, 5, 8; B-1105–B-1108 ready), dev synced (Risa 0.3.0 pin), CI run full on da375f39 (run 46234124288): `file`, one branch failure (blame: slices 4/5): `assistantAction.int.test.ts` interval dose ids (:504). Slice 5's fix (3de592475: a new rule's span starts before its first dose; `slotAt` floored to the minute) merged d1616eba7. **Full rerun green on 13a0a654 (run 46235186926).** Slices 4, 5, 8 worktrees removed. PR #391 open; Codex review waiting; lean browser suite plus phase2 and roundtrip running. Next: on green `risa rm` slices 4, 5, 8, then PR, Codex review, land. wave 3 landed in dev through PR #387 (dev at add9bb2; sync at the wave 4 boundary: up to date). **Wave 4 running:** slice 4 merged a452f7dd1 (worktree kept till green; seeds changed, so the wave tier is likely full; B-1110 filed: the form drops an interval's amount); slice 5 merged cffb7e819 (B-1105, B-1106, B-1108 in part; its Postgres `answerRuns` has run in no integration test yet: the wave's CI run covers `assistantAction.int.test.ts` and `todays_doses`); slice 8 now also carries B-1108's rest (one-tap Given and the Dose sheet post the instance's moment). For slice 7: `dose_schedule` reads no doses, so from given shows no next once given. Known edge: sure answers use the current rule's gap, so on a change day an old from-given span's seed can be slightly off. Backlog session (2026-11-29): fold B-1105, B-1106, B-1108 into slice 5; add B-1107 as slice 8 in wave 4; **wave 4 lands only with all four fixed** (slice 4 is the first that can save an interval; if 5 or 8 slips, slice 4 waits). Slice 8 shares `dueDoses.ts` with slice 5, so it is blocked by 5. Backlog: B-1101 fixed on dev at 50fa546d1 (Risa v0.3.0 pin, breaking; risa.json risaVersion 0.3.0): `risa sync` before wave 4's CI run; no landing past B-1101 anymore. B-938 stays in progress. B-1104 (booklet flake) filed to fixes-tooling. Notes for later slices: `intervalSlots` needs `now` (slice 7's weekly sheet needs its own grid walk or an option); `everyMinutes: 30` gives two issues on one path (slice 4's form shows the first); from due over 4 h, a dose 2–4 h after an overdue instance answers nothing (window rule); `doseSlotsBetween` gives intervals no slots and omits `lastAnswers` (slices 5/6); interval pass keys contain an ISO moment.

## Architectural decisions

- **One rule, one engine:** the interval rule and the pure instances module are written for a medication now and a Med time in `med-intervals-2`; nothing here is medication-only that a Med time would need.
- **No migration:** the interval kind lives in the `schedule` jsonb, validated by the shared Zod schema; every read goes through `normalizeSchedule`.
- **The same slot shape:** interval doses are `DoseSlot`s with a clock time and no pass, so `duePasses`, Given all, Undo and the timeline work unchanged. **Interval ids are keyed by moment:** an interval slot's dose id (`doseSlotIdFor`) and round key (`duePasses`) use its instance's moment, since at every 1 h two instances share a day and clock time at the fall-back hour. Clock slots keep their keys, so no id already written changes.
- **One window:** an interval dose's window (the smaller of 120 minutes and half the interval) is used in matching and passed to `doseSlotIdFor` by every writer, so a dose's id and its instance agree on the day.
- **Pure and zoned:** intervals are elapsed time; all clock text is in the recipient's zone.
- **History is read, never written:** a change of interval is the existing change entry; past days read the rule they had.
- **One source for each rule:** the device, the connector and quick entry reach interval doses through `intervalSlots` and `dueDoses`/`doseSlotsBetween`, never a copy.
- **Readers change with their slice:** once the kind joins the union (slice 2), only typecheck-forced readers change there; the others (if/else and filters on `asNeeded`) change in the slice that already edits their file, before slice 4 lets anyone save the kind. Until then they treat an interval schedule as scheduled with no slots, which nothing can create.
- All seed and test data is fictional.

## How to run this plan

Starts after `connectors-3` lands: it holds `dueDoses.ts`, `packages/data/src/db/schema/medications/index.ts`, `medicationService.ts`, `assistantActionService.ts` and the connector tools, and it creates files this plan changes (`doseRecord.ts`, `pastDoses.ts`, `addMedication.ts`, `logPastDoses.ts`, their tests). Check its row is done, then sync; if a named file moved, follow it (`prd anchors`).

Waves: 1 is slice 1; 2 slice 2; 3 slice 3; 4 slices 4 and 5 (disjoint files), then 8 after 5 (both edit `dueDoses.ts`); 5 slice 6; 6 slice 7. No migration and no synced column, so the waves land as they go green. Slice 4 is the first that can save the kind; it is blocked by slice 3, so the due engine and the dose writers are in first.

**Hot files:** `packages/data/src/db/schema/medications/`, `apps/web/app/lib/medications/`, `apps/web/app/routes/app/groups/medications/`, `packages/data/src/services/assistantActionService.ts`, `packages/data/src/services/medicationService.ts`, `packages/api/src/connectors/tools/`.

**Not touched:** the medication page `routes/app/groups/medication/route.tsx` (todo-links' hot file): it shows the schedule through `scheduleText`.

**Docs to fold at landing:** medications.md (the interval kind, the instances module, missed vs overdue, the window, the form, the weekly sheet); connectors.md (interval text, `add_medication`'s interval branch, logging onto interval doses).

**Backlog:** claim B-938 when slice 1 starts; leave it in progress at this topic's end (`med-intervals-2` finishes it), with a note of what landed.

## Slice 1: The interval rule and its instances

Stack: no · Reads: docs/domain/medications.md · Tests: unit

**User stories:** US 2, 4, 5 (the engine).

**Build:**

- New `packages/data/src/db/schema/medications/intervalRule.ts`: the rule type (`everyMinutes`, `from` `due | given`, `startsAt`), `intervalRuleZSchema`, its limits (60–1440 minutes), `intervalWindowMinutes` (the smaller of 120 and half the interval) and `intervalText` ("every 4 hours, from when given"). Standalone: not yet in `MedicationSchedule`.
- New pure `packages/data/src/db/schema/medications/intervalSlots.ts` (`intervalSlots`): a rule, the doses that can answer it, the latest answer before the range and a range in; instances out with their answering dose. From-due grid, from-given chain (given, skipped or refused answer), the window, elapsed time across DST, only the next upcoming one, and each instance's missed-or-overdue rule from the PRD's _Decisions_.
- Both exported from `packages/data/src/db/schema/medications/index.ts`.

**Acceptance criteria:**

- Unit (new `intervalRule.test.ts`): bounds (0 h and 25 h refused, 1 h and 24 h accepted), `from`, a bad `startsAt` refused with its path; the window at 1, 2, 4 and 12 hours; `intervalText` for both anchors.
- Unit (new `intervalSlots.test.ts`): from due and from given; a late dose keeps the grid (from due) and moves the chain (from given); skipped and refused answer; a dose outside the window answers nothing; DST spring and fall, with every 1 h across fall-back giving two instances at one clock time, each with its own moment; a start in the future; only one upcoming; from-due missed once the next is due; from-given overdue with no next.

**Blocked by:** none. **Blocks:** 2, 3.

## Slice 2: The interval kind joins the schedule

Stack: no · Reads: docs/domain/medications.md · Tests: unit

**User stories:** US 1 (reading).

**Build:**

- `medication.ts`: `{ type: "interval", ...rule, amount? }` in `MedicationSchedule`, `MedicationScheduleInput` and `medicationScheduleZSchema` (through `intervalRuleZSchema`); `normalizeSchedule` reads it; `sameSchedule` compares interval fields.
- The typecheck-forced readers only: `medicationPass.ts` `slotTimes` (no clock slots), `medicationDisplay.ts` `scheduleText` (through `intervalText`), `apps/web/app/lib/medications/medications.sync.ts`. The rest change in later slices (_Architectural decisions_).

**Acceptance criteria:**

- Unit (`medication.test.ts`): an interval schedule parses and normalizes; a bad one fails with field paths; `sameSchedule` is true for two equal interval schedules and false when `everyMinutes`, `from` or `startsAt` differ.
- Unit (`medicationDisplay.test.ts`): the interval text for both anchors, with an amount.
- `pnpm typecheck` clean; existing tests unchanged.

**Blocked by:** 1. **Blocks:** 3, 5.

## Slice 3: Due interval doses, on the device and the server

Stack: no · Reads: docs/domain/medications.md, docs/domain/assistant.md, docs/domain/connectors.md · Tests: unit, integration

**User stories:** US 2, 4, 5, 10.

**Build:**

- `dueDoses.ts` `dueDoses`: interval medications take their slots from `intervalSlots` instead of `expandSlots`, and are left out of the as-needed filter; an open interval slot from yesterday is in today's `slots`; `DueDosesInput` gains `lastAnswers` (the latest answered dose per interval medication), **required**.
- Every caller supplies it: `apps/web/app/lib/medications/dueDoses.sync.ts` (a query beside the doses since yesterday), `packages/api/src/connectors/tools/todaysDoses.ts`, and `assistantActionService.ts`' two `dueDoses` calls.
- The dose writers: `assistantActionService.ts` `scheduledDose` finds an interval medication's instance (day and clock time), and both it and the device writer in `apps/web/app/lib/medications/medications.sync.ts` key an interval dose's id by its instance's moment (`doseSlotIdFor`, with `intervalWindowMinutes`), and `duePasses` keys an interval slot's round by its moment, so quick entry, `log_dose` and the app answer interval doses without a duplicate.

**Acceptance criteria:**

- Unit (`dueDoses.test.ts`): an interval med beside clock meds keeps both right; from-given overdue through midnight stays on Today; a dose matches its instance within the window; an extra dose warns (`doseWarnings`); the latest answer older than yesterday anchors from given.
- Unit (`duePasses.test.ts`): interval slots roll into time-keyed passes; Given all writes one dose each with distinct slot ids; `doseSlotIdFor` with the interval window gives a 23:30 instance given at 00:20 the instance's id; every 1 h across fall-back, the two 01:30 instances get distinct dose ids and rounds; a clock slot's id is unchanged.
- Unit (`medications.sync.test.ts`): the device's dose write for an interval medication near midnight takes the instance's slot id.
- Integration (`packages/data/src/services/assistantAction.int.test.ts`): a quick-entry dose of an interval medication answers its due instance with the slot id; a second one for the same instance takes a random id.

**Blocked by:** 1, 2. **Blocks:** 4, 5.

## Slice 4: Set and change an interval

Stack: no · Reads: docs/domain/medications.md, docs/domain/components.md · Tests: component, unit, integration

**User stories:** US 1, 2, 3, 4, 6.

**Build:**

- `apps/web/app/components/medications/ScheduleFields.tsx`: a third choice, Every few hours, with new `apps/web/app/components/medications/IntervalFields.tsx` (hours 1–24, from due or from given, Next dose at with its default from the PRD's _Decisions_), inline, no overlay.
- `medicationFormData.ts` parses it into the interval kind; `routes/app/groups/medications/edit/route.tsx`'s loader reads the medication's latest answer and due instance for the Next dose at default.
- `MedicationListItem.tsx`: an interval medication gets the scheduled log control.
- `packages/data/src/db/seeds/medications.ts`: append one fictional interval medication.

**Acceptance criteria:**

- Unit (`medicationFormData.test.ts`): the three kinds parse; the Next dose at default for both anchors.
- Component (`medicationForm.browser.test.tsx`): choosing Every few hours and saving; editing 6 h to 4 h saves with the default next dose; the fields show the shared schema's messages.
- Component (`today.browser.test.tsx`): Today shows an interval med's due dose and its next only; Given logs it and the next comes due an interval later (from given).
- Component (`medicationList.browser.test.tsx`): an interval medication's row shows its text and log control.
- Integration (`medication.int.test.ts`): an interval schedule saves through the service and writes one change entry; saving it unchanged writes none.

**Blocked by:** 3. **Blocks:** none.

## Slice 5: History and the days ahead

Stack: no · Reads: docs/domain/medications.md · Tests: unit

**User stories:** US 7.

**Build:**

- `scheduleHistory.ts` `scheduleHistory`: interval before and after a change (old instances stop at the change; the new rule starts at its `startsAt`), and switches between kinds.
- `dueDoses.ts` `doseSlotsBetween` and `missedDoseCounts`: interval doses through `intervalSlots`, so visit prep counts them.
- `doseSchedule.ts` `doseSchedule`: interval medications out of its as-needed filter; from due laid out, from given only the next due one.
- **B-1105:** the from-given chain seeds from the dose that actually answered it, not the newest dose before yesterday (an extra one): `dueDoses.ts` (`intervalDoseSlots`' last answer), `apps/web/app/lib/medications/dueDoses.sync.ts` (`lastAnswersQuery`) and `packages/data/src/models/timelineEntry/timelineEntryModel.ts` (`latestDoses`).
- **B-1106:** a clock-to-interval switch keeps yesterday's clock slots (and their given and missed doses) in `dueDoses`, through `scheduleHistory`.
- **B-1108:** `duePasses.ts` carries the instance's own moment (`at`) through dose planning instead of rebuilding it from `scheduledFor` and `occurredAt`, so a from-given dose overdue over a day gets one slot id whenever it's logged.

**Acceptance criteria:**

- Unit (`scheduleHistory.test.ts`): a 6 h to 4 h change on a day reads both rules; as needed to interval and back.
- Unit (`dueDoses.test.ts`, `doseSlotsBetween` cases): a week with an interval change counts missed doses under each rule.
- Unit (`doseSchedule.test.ts`): interval doses per day for both anchors.
- Unit (`dueDoses.test.ts`): an extra dose before yesterday doesn't move an overdue from-given instance as the query window moves (B-1105); after a clock-to-interval switch today, yesterday's clock doses (given and missed) stay (B-1106).
- Unit (`duePasses.test.ts`): a from-given dose overdue over a day gets the same slot id logged at the window's edge and a day later (B-1108).

**Blocked by:** 2, 3. **Blocks:** 6, 7, 8.

## Slice 6: Past doses through the connector

Stack: no · Reads: docs/domain/medications.md, docs/domain/connectors.md · Tests: unit, integration

**User stories:** US 9, 10.

**Build:**

- connectors-3's `doseRecord.ts` (`doseRecord`, `sheetDoseOutcomes`): interval doses are in the record, and a mark names one by day and clock time; at the fall-back hour a repeated clock time names the earlier, and an optional `at` on the mark names either.
- `packages/api/src/connectors/tools/pastDoses.ts` and `logPastDoses.ts`: descriptions say interval doses are listed and marked like any other.

**Acceptance criteria:**

- Unit (`doseRecord.test.ts`): interval doses in the record for both anchors; a mark on an interval dose is `add`, one at a time it isn't due is `noSlot`; at the fall-back hour a bare 01:30 mark takes the earlier dose and one with `at` the later.
- Integration (`logPastDoses.int.test.ts`): a mark on a past interval dose logs it at the instance's moment with its slot id; `past_doses` then shows it given.

**Blocked by:** 5. **Blocks:** 7.

## Slice 7: The weekly sheet and adding through the connector

Stack: no · Reads: docs/domain/medications.md, docs/domain/connectors.md, docs/domain/components.md · Tests: unit, component, integration

**User stories:** US 8, 9.

**Build:**

- `print/week/weeklySheet.ts` and `WeeklyChart.tsx`: the "Every few hours" group, a G/S/R line per expected dose a day, times for from due, blank for from given.
- `packages/api/src/connectors/tools/addMedication.ts`: an interval branch in its schedule input (every hours, from, next dose at, default now), mapped to the interval kind and validated by the shared schema; its description.
- `listMedications.ts` (`maxPerDay` null for interval), `todaysDoses.ts` and `doseSchedule.ts` (the tool): descriptions and text mention interval doses.

**Acceptance criteria:**

- Unit (the `weeklySheet` tests): interval rows per day for both anchors.
- Component (`print.browser.test.tsx`): the weekly sheet shows the interval group.
- Integration (`addMedication.int.test.ts`): an every-4-hours medication added through the tool is in `list_medications` with its text and in `todays_doses`; an interval of 0 or 25 hours is an `isError` result that writes nothing.

**Blocked by:** 5, 6. **Blocks:** none.

## Slice 8: The strip's next interval dose, and one-tap Given's moment

Stack: no · Reads: docs/domain/medications.md, docs/domain/timeline.md · Tests: unit, component · Model: opus

**User stories:** US 4.

**Build (B-1107, B-1108's rest):**

- `dueDoses.ts`: the upcoming interval instance is kept when it falls tomorrow (today's `isToday` filter drops it), so callers get the real next dose.
- `apps/web/app/lib/medications/medicationStrip.ts` and `apps/web/app/routes/app/groups/timeline/useMedicationStrip.ts`: an interval medication's next dose is that instance, never a daily repeat of today's first time.
- **B-1108's rest:** Today's one-tap Given (`apps/web/app/routes/app/groups/medications/todayDose.ts`) and the Dose sheet (`apps/web/app/routes/app/groups/timeline/DoseForm.tsx`) post the interval slot's moment (`slot.at`), and the device writer passes it as `slotAt` (slice 5 added it to `doseSlotIdFor` and `DoseInput`), so a from-given dose overdue over a day gets one slot id from every control.

**Acceptance criteria:**

- Unit (`medicationStrip.test.ts`): after today's last interval dose, the strip's next is the engine's next instance (every 6 h from 22:00 gives 04:00), for both anchors; a clock medication's next is unchanged.
- Unit (`dueDoses.test.ts`): the next interval instance past midnight is returned.
- Unit (`todayDose.test.ts`): a from-given dose overdue over a day, given by one tap, gets the same slot id as Given all for it.

**Blocked by:** 5. **Blocks:** none.
