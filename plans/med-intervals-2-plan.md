# Plan: Interval Med times (med-intervals-2)

> Source PRD: [`plans/med-intervals-2-prd.md`](med-intervals-2-prd.md). User-story numbers (US) refer to it. Backlog item B-981 (part 2 of B-938). As-needed Med times and the as-needed minimum gap (B-1146) follow in `med-intervals-3`.

## Hand-over

From the planner (2026-11-29), handing over at the context watch's soft limit. **Done:** this PRD and plan (7 slices, interval Med times) and two skeptic passes, both send-back (s147: fixed in this draft; s148: not yet fixed). The topic is flagged `hold`. **The user's answer (ask a561): "Rework and split".**

**Left:**

1. Fix s148: five callers pick a round by `passId` alone and would pick the wrong round of an interval Med time: `assistantActionService.ts` `passDoses` (the `give_pass` tool and the assistant's givePass), `apps/web/app/lib/assistant/quickEntry.sync.ts` (device give-pass), `apps/web/app/components/quick-entry/useQuickEntryPasses.ts` (the due flag and open count), `apps/web/app/routes/app/groups/timeline/new-dose/route.tsx` (`asked`), and `assistantActionService.ts` `roundOf` (`log_past_doses`: key by the round's moment through `passLogIdFor`/`DuePass.key`; clock ids byte for byte). Write one pure "current round of a Med time" rule in `duePasses.ts` (due now, else the next) that they all use. Also fix the PRD's resolver row to name these lookups, and say that `todays_doses` prints one `id <passId>` for several rounds and that `give_pass` takes the current round.
2. Split as the user chose: **med-intervals-2** gets storage, the engine and the server and device reads (slices 1, 2, 4, 5 and 6 here; slice 3, the service, could go either way). **med-intervals-3** gets the current-round rule, the five lookups and the Med time form (slice 7). **med-intervals-4** gets as-needed Med times (file a new item split from B-981) and B-1146. Write a PRD and plan for med-intervals-3 on this branch (or leave it `to-write` with the note), add rows (`risa backlog prd add med-intervals-3`, `med-intervals-4`) and set `care-booklet-4`'s after to `care-booklet-3,med-intervals-4`. Set B-1146 to `prd=med-intervals-4`.
3. The backlog session released the hold and moved the topic first (the user, 2026-11-29: "make sure it runs whenever it is supposed to"). Land it **unheld**; never set `flags+=hold` again. If a reviewer sends the plan back, file a question instead of holding. Then triage (B-981 note), set the row (`after=med-intervals hot=…`, see _How to run this plan_), land, report, `risa rm`.

## Status

| Slice | Wave | State   | Merge into `prd/med-intervals-2` (slice commits) |
| ----- | ---- | ------- | ------------------------------------------------ |
| 1     | 1    | planned |                                                  |
| 2     | 2    | planned |                                                  |
| 4     | 2    | planned |                                                  |
| 3     | 3    | planned |                                                  |
| 5     | 3    | planned |                                                  |
| 6     | 3    | planned |                                                  |
| 7     | 4    | planned |                                                  |

**From the user:** (none yet)

## Architectural decisions

- **The timing is on the Med time:** `medication_pass.timing` (null: clock; else the shared interval rule). Medications keep naming the Med time with `{ passId }` slots; nothing about a medication's own schedule shape changes but an optional `passId` on the interval kind, set only by the resolver, never stored.
- **One resolver:** `scheduleWithPasses(schedule, passes)` reads a medication in an interval Med time as the interval kind with the Med time's rule and `passId`. Every reader that branches on the schedule kind reads through it (or through `dueDoses`, which resolves at its entry); none copies the rule.
- **One change entry:** a timing change is a `passMoved` entry with `beforeTiming`/`afterTiming`; history, the timeline, visit prep, `list_timeline` and scrub stay on one shape.
- **Rounds chain together:** from given, a Med time's instances are read once over all its medications' doses (the earliest answering dose answers the round); each medication's slots fall at those instances.
- **Ids by moment:** interval Med time slots key their dose ids and rounds by the instance's moment, `slotIdReach` through the resolved kind, `duePasses`' pass key as `pass:<passId>@<moment>` (slice 4: it checks the pass first today). Clock keys and ids stay byte for byte.
- **The `time` column stays:** an interval Med time keeps its last clock time there (a new one its first dose's clock time); the service and the device writer save the same.
- **Until slice 7 nothing can save an interval timing:** slices 1–6 land inert; slice 7 (the form) is blocked by the service, the engine and the callers.
- All seed and test data is fictional.

## How to run this plan

Waves: 1 is slice 1; 2 slices 2 and 4 (disjoint files and checks); 3 slices 3, 5 and 6 (disjoint files and checks); 4 slice 7. **Adds a migration** (slice 2: the column and the scrub function's `passMoved` keys); one pending migration for the topic.

**Hot files:** `packages/data/src/db/schema/medications/`, `apps/web/app/lib/medications/`, `apps/web/app/routes/app/groups/medications/passes/`, `packages/data/src/services/medicationPassService.ts`, `packages/data/src/services/assistantActionService.ts`, `packages/api/src/connectors/tools/todaysDoses.ts`, `packages/data/src/domain/sync/scrub.ts`.

**Another topic's hot file:** `packages/api/src/syncRegistry.ts` (`undo-first`): slice 2 adds `timing` to its `medicationPass` entry only (this area's region; `undo-first` edits other entries). If `undo-first` has landed by then, nothing to mind; else sync first and keep to that entry.

**Docs to fold at landing:** medications.md (Med time timing, the resolver, rounds by chain, the refusal, the delete rule, `passMoved` timing); sync.md (the pass's `timing` column); connectors.md (interval Med times read through the resolver).

**Backlog:** claim B-981 when slice 1 starts; at the end, B-938 and B-981 are done unless `med-intervals-3`'s as-needed Med time item is still open (it carries B-981's other half).

## Slice 1: Med time timing, pure

Stack: no · Reads: docs/domain/medications.md · Tests: unit · Blocked by: none · Check: packages/data/src/db/schema/medications/medicationPass.test.ts

**User stories:** US 1, 2, 3 (the rule), 6 (the entry).

**Build:**

- `packages/data/src/db/schema/medications/medicationPass.ts`: `PassTiming`, `passTimingZSchema` (null or `{ type: "interval", ...intervalRuleZSchema }`), optional `timing` on `medicationPassCreateZSchema`, `medicationPassUpsertZSchema`, `medicationPassUpdateZSchema`; `PassLike` gains optional `timing`; `passTimingText`; `passMoved` compares time and timing and returns `beforeTiming`/`afterTiming`; new `scheduleWithPasses` (the PRD's _Implementation decisions_, the resolver; a mix reads as the interval Med time alone); `slotTimes` skips interval Med times; `withoutPass` turns an interval Med time's slot into the medication's own interval schedule with its rule.
- `packages/data/src/db/schema/medications/medication.ts`: `passMovedDetailsZSchema` gains optional `beforeTiming`/`afterTiming`; the interval kind gains an optional `passId` (resolver only; `medicationScheduleZSchema` refuses it on save).
- `packages/data/src/db/schema/medications/medicationDisplay.ts`: `passMovedText` reads a timing change; `slotLabels` labels an interval Med time with its `passTimingText`.

**Acceptance criteria** (all in `medicationPass.test.ts`):

- The timing parses (null, interval) and refuses a bad rule with its path; create and update take it.
- `passMoved`: a time change as before; a clock-to-interval, interval-to-interval and interval-to-clock change each return both timings; an unchanged save null.
- `scheduleWithPasses`: a medication in an interval Med time reads as its rule with `passId` and amount; one in a clock Med time unchanged; a mix reads as the interval alone.
- `slotTimes` leaves out an interval Med time; `withoutPass` on one gives the interval schedule.
- `passMovedText` and `scheduleText` for an interval Med time ("Comfort, every 4 hours, from when given").

**Blocks:** 2, 4.

## Slice 2: Stored, scrubbed and uploaded

Stack: no · Reads: docs/domain/medications.md, docs/domain/sync.md, docs/domain/data-layer.md · Tests: integration · Blocked by: 1 · Check: packages/api/src/scrub.int.test.ts

**User stories:** US 7.

**Build:**

- `packages/data/src/db/schema/medications/medicationPass.ts`: the nullable `timing` jsonb column; **adds a migration** (generated) for it, with a hand-written `CREATE OR REPLACE` of `scrub_entry_details` whose `passMoved` branch keeps `beforeTiming` and `afterTiming`.
- `packages/data/src/domain/sync/scrub.ts`: `PASS_MOVE_KEPT` gains both keys (the twin).
- `packages/api/src/syncRegistry.ts`: the `medicationPass` entry's content takes `timing` as jsonb (the upload; the device's copy is slice 6).

**Acceptance criteria:**

- Integration (`scrub.int.test.ts`): the SQL and TypeScript scrubs agree on a deleted Med time's `passMoved` entry with timings (both kept, the name cleared).
- `pnpm typecheck` clean; the migration applies on a fresh datastore.

**Blocks:** 3, 5, 6.

## Slice 3: Saved through the service

Stack: no · Reads: docs/domain/medications.md, docs/domain/data-layer.md · Tests: integration · Blocked by: 2 · Check: packages/data/src/services/medicationPass.int.test.ts

**User stories:** US 1, 3, 7.

**Build:**

- `packages/data/src/services/medicationPassService.ts`: create and update save `timing`; a timing change writes the `passMoved` entry (with timings) in the same transaction, idempotent on replay; an interval timing is refused while a live medication in the Med time has another slot (a field issue naming them); delete rewrites an interval Med time's medications to their own interval schedule (`withoutPass`).

**Acceptance criteria** (all in `medicationPass.int.test.ts`):

- Saving every 4 hours writes one entry with both timings; saving it unchanged writes none; a replay of the device's upload writes none more.
- A Med time with a medication that has another slot is refused with the medications named; nothing is written.
- Deleting an interval Med time leaves its medication on an interval schedule with the same rule.

**Blocks:** 7.

## Slice 4: History and rounds read a Med time's timing

Stack: no · Reads: docs/domain/medications.md · Tests: unit · Blocked by: 1 · Check: packages/data/src/db/schema/medications/dueDoses.test.ts

**User stories:** US 2, 4, 5, 6, 8.

**Build:**

- `packages/data/src/db/schema/medications/scheduleHistory.ts`: passes carry `timing`; a `passMoved` entry's timings are undone as its times are, so at each moment a slot reads its Med time's timing then; `intervalsBetween` returns an interval Med time's spans (with `passId`; a change stops the old rule, the new one starts at its `startsAt`) and `slotsOn` gives no clock slot for it. `doseRecord` and the weekly sheet read through it, unchanged.
- `packages/data/src/db/schema/medications/duePasses.ts` (`passKeyOf`): an interval Med time's slot keys as `pass:<passId>@<at>`, so the round due now and the next are two `DuePass`es with two round ids; clock keys unchanged.
- `packages/data/src/db/schema/medications/dueDoses.ts`: `dueDoses` and `doseSlotsBetween` resolve each medication through `scheduleWithPasses` at their entry, so slots carry the resolved kind (and `duePasses`, `slotIdReach` and the Today strip see it); `intervalDoseSlots` reads one chain per from-given interval Med time over all its medications' doses and `lastAnswers` (the PRD's _Decisions_ round rule), each medication's slots at the chain's instances with `passId` set; from due, each medication's grid as now. `doseWarnings` finds an interval Med time's instance the same way.

**Acceptance criteria** (all in `dueDoses.test.ts`):

- Two medications in a from-given Med time every 4 hours: one given at 10:05 and one at 10:20 answer one round; the next round is due at 14:05 for both. One refused, one given: the round is answered from the earliest answer.
- From due: both on the grid; a late dose keeps it.
- History (`doseSlotsBetween` over a week): a Med time moved from 08:00 to every 6 hours reads the morning slot before and the interval after; every 6 to every 4 hours splits at the change; back to a clock time; a deleted interval Med time keeps its rule for the days it held.
- Slots carry `passId`; `duePasses` rolls them into one round per instance (today's due round and the next apart, with distinct `passLogIdFor` ids); every hour across fall-back, two rounds with distinct keys; a clock Med time's key and round id byte-identical to before. A medication in a clock Med time beside them unchanged.

**Blocks:** 5, 6.

## Slice 5: The server reads through the Med time

Stack: no · Reads: docs/domain/medications.md, docs/domain/assistant.md, docs/domain/connectors.md · Tests: integration · Blocked by: 2, 4 · Check: packages/data/src/services/assistantAction.int.test.ts

**User stories:** US 5, 8.

**Build:**

- `packages/data/src/services/assistantActionService.ts` (`lastAnswersOf`, `scheduledDose`) `packages/api/src/connectors/tools/todaysDoses.ts` and `packages/api/src/connectors/tools/doseSchedule.ts` (its Every few hours list and the medications it hands `planAhead`, which then needs no change): resolve medications through `scheduleWithPasses` with the group's passes before asking for last answers (so the timeline entry service, `undo-first`'s, is not edited) and before choosing the slot and id.

**Acceptance criteria:**

- Integration (`assistantAction.int.test.ts`): a quick-entry dose of a medication in a from-given interval Med time answers its round with the round's slot id; a second one for the same instance takes a random id; a dose for its other medication after the round's earliest answer joins the same round.
- `dose_schedule` has no test file of its own: it and `planAhead` read the resolved kind, which the existing `doseSchedule.test.ts` interval cases cover. Existing `todaysDoses` tests unchanged.

**Blocks:** 7.

## Slice 6: The device reads through the Med time

Stack: no · Reads: docs/domain/medications.md, docs/domain/sync.md · Tests: unit · Blocked by: 2, 4 · Check: apps/web/app/lib/medications/medications.sync.test.ts

**User stories:** US 5, 7.

**Build:**

- `powersync/sync-config.yaml` (the pass query selects `timing`) and `apps/web/app/lib/sync/schema.ts` (`medicationPasses` gains `timing`).
- `apps/web/app/lib/medications/dueDoses.sync.ts`: `lastAnswersQuery` includes a medication whose slot names an interval Med time (joining `medication_pass.timing`), with that Med time's gap.
- `apps/web/app/lib/medications/medications.sync.ts`: the device's dose writer resolves the schedule with the group's passes before `slotIdReach` and the slot it names.

**Acceptance criteria:**

- Unit (`medications.sync.test.ts`): the device's dose write for a medication in an interval Med time takes the instance's slot id; one in a clock Med time unchanged.
- `pnpm typecheck` clean.

**Blocks:** 7.

## Slice 7: The Med time form

Stack: no · Reads: docs/domain/medications.md, docs/domain/components.md · Tests: component · Blocked by: 3, 5, 6 · Check: apps/web/app/routes/app/groups/medications/passes/passes.browser.test.tsx

**User stories:** US 1, 2, 3, 4, 5.

**Build:**

- `apps/web/app/routes/app/groups/medications/passes/PassForm.tsx`: a timing choice, At a time or Every few hours; the latter shows the medication form's `IntervalFields` (unchanged) inline (hours, from due or given, Next dose at with the PRD's default), no overlay.
- `apps/web/app/routes/app/groups/medications/passes/passActions.ts` (`passActionFromForm`): parses the timing.
- `apps/web/app/lib/medications/medicationPasses.sync.ts` (`createPass`, `updatePass`, `removePass`, `toPass`): writes and reads `timing`, writes the `passMoved` entry with timings, the same refusal and delete rule as the service.
- The Med times tab lists an interval Med time with its text (`passTimingText`, through the list's existing label).

**Acceptance criteria** (all in `passes.browser.test.tsx`):

- Adding "Comfort" every 4 hours from given saves the timing and shows its text and its next round.
- Editing every 6 to every 4 hours saves with the default Next dose at and writes one change entry.
- A Med time whose medication has another slot shows the refusal on the field.
- Given all on its due round answers both medications; the next round comes due 4 hours later.

**Blocks:** none.
