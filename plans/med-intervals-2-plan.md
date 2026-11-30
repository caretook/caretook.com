# Plan: Interval Med times (med-intervals-2)

> Source PRD: [`plans/med-intervals-2-prd.md`](med-intervals-2-prd.md). User-story numbers (US) refer to it. Backlog item B-981 (part 2 of B-938). Split by the user (ask a561, "Rework and split"): the current-round rule, the round lookups and the Med time form follow in `med-intervals-3`; as-needed Med times and the as-needed minimum gap (B-1146) in `med-intervals-4`.

## Status

| Slice | Wave | State  | Merge into `prd/med-intervals-2` (slice commits) |
| ----- | ---- | ------ | ------------------------------------------------ |
| 1     | 1    | landed | feb9cb202 (adf7955e8)                            |
| 2     | 2    | landed | a61a135d5 (544129737)                            |
| 4     | 2    | landed | 221da3f51 (1b466bf99)                            |
| 3     | 3    | merged | e321e5fab (7eb4017dd)                            |
| 5     | 3    | merged | 25cfcdc14 (17c26bafa)                            |
| 6     | 3    | merged | 9cc401e5c (4c7f43124)                            |

**From the user:** (none yet)

**Landing mode:** run everything through (started by the dispatcher, 2026-11-29): start every ready slice, land each green wave, ask only real questions.

**History:** earlier hand-offs and landed waves' rows are in [`plans/med-intervals-2-history.md`](med-intervals-2-history.md) (`risa status-trim`).

**Plan change:** the `medication_pass` stream column (sync-config.yaml) moved from slice 6 to slice 2 (the roles guard wants column and stream together); slice 6 skips that line. The service still drops `timing` on update (slice 3). Codex out of credits.

**Log:** 2026-11-29: wave 1 landed as 31bbed141 (PR 459); wave 2 as e0870795c (PR 460: full CI green, 11/11 browser checks; both --no-review, Codex out of credits; docs folded). Rotated after wave 2. Wave 3: `risa sync` found no merge needed (`code-health-9` and `undo-first` already in the base); slices 3, 5 and 6 started on opus, one background agent each. All three merged; their limits are noted on B-1159. Synced dev (95e538e78); requested `ci run components` and `browser --changed` (phase2, roundtrip, live-notes) on it. Docs folded. Browser checks 3/3 green. CI run 46326667677 (95e538e78): brake, both ours: static (`createPass` inserts the timing object into the device's text column; fix sent to slice 6's agent) and a flaky slice 3 test (slot order; fix sent to slice 3's agent). Both fixes merged (c7baae4a0, f9845c490). **Next:** the new `ci run components` and roundtrip rerun on this tip, PR, land (`--no-review` only if `review` exits 4), B-981 note, `risa rm`. This worktree's stack has 0061 applied by `datastore:migrate`: the permission system denied `datastore:reset` and reading `packages/data/.env` here; don't work around either.

**Slice 4's hand-off, for 5 and 6:** slots' `medication.schedule` is resolved per slot (never store it); callers may pass stored or resolved medications, but must pass `timing` on passes, else all reads as clock (`DoseRecordInput`, `DoseScheduleInput` type passes without it). `lastAnswers` use the Med time's gap (`intervalAnswerGapMinutes`) for every medication in it and include recently stopped ones. `schemaExports.test.ts` is edited by each new export. Known limits are on B-1159.

**Also for 3:** `medicationPassContentZSchema` needs `timing`; `passMoved`: `timing: undefined` unchanged, null clock; the `timing` upload (PUT and PATCH) has no test. **For 6:** device `withoutPass` (`medications.sync.ts:394`), `toPass`, `PassRow`, `updatePass` carry no timing (the device's pass writer is B-1159's unless slice 6 needs it).

**Permissions:** slice 2's agent had one combined read command denied (it included the migration journal and drizzle.config.ts); it read the two sources it needed with Read and did not print those files.

## Architectural decisions

- **The timing is on the Med time:** `medication_pass.timing` (null: clock; else the shared interval rule). Medications keep naming the Med time with `{ passId }` slots; nothing about a medication's own schedule shape changes but an optional `passId` on the interval kind, set only by the resolver, never stored.
- **One resolver:** `scheduleWithPasses(schedule, passes)` reads a medication in an interval Med time as the interval kind with the Med time's rule and `passId`. Every reader that branches on the schedule kind reads through it (or through `dueDoses`, which resolves at its entry); none copies the rule.
- **One change entry:** a timing change is a `passMoved` entry with `beforeTiming`/`afterTiming`; history, the timeline, visit prep, `list_timeline` and scrub stay on one shape.
- **Rounds chain together:** from given, a Med time's instances are read once over all its medications' doses (the earliest answering dose answers the round); each medication's slots fall at those instances.
- **Ids by moment:** interval Med time slots key their dose ids and rounds by the instance's moment, `slotIdReach` through the resolved kind, `duePasses`' pass key as `pass:<passId>@<moment>` (slice 4: it checks the pass first today). Clock keys and ids stay byte for byte.
- **The `time` column stays:** an interval Med time keeps its last clock time there (a new one its first dose's clock time); the service and the device writer save the same.
- **This topic lands inert:** nothing here can save an interval timing from a screen (the form is `med-intervals-3`), so the round lookups that pick a round by `passId` alone (s148) can't yet meet an interval Med time; `med-intervals-3` fixes them before its form.
- All seed and test data is fictional.

## How to run this plan

Waves: 1 is slice 1; 2 slices 2 and 4 (disjoint files and checks); 3 slices 3, 5 and 6 (disjoint files and checks). **Adds a migration** (slice 2: the column and the scrub function's `passMoved` keys); one pending migration for the topic.

**Hot files:** `packages/data/src/db/schema/medications/`, `apps/web/app/lib/medications/`, `packages/data/src/services/medicationPassService.ts`, `packages/data/src/services/assistantActionService.ts`, `packages/api/src/connectors/tools/todaysDoses.ts`, `packages/data/src/domain/sync/scrub.ts`.

**Another topic's hot file:** `apps/web/app/lib/medications/medications.sync.ts` (`code-health-9`): slice 6 edits only the dose writer's slot choice; sync first if `code-health-9` has landed. And `packages/api/src/syncRegistry.ts` (`undo-first`): slice 2 adds `timing` to its `medicationPass` entry only (this area's region; `undo-first` edits other entries). If `undo-first` has landed by then, nothing to mind; else sync first and keep to that entry.

**Docs to fold at landing:** medications.md (Med time timing, the resolver, rounds by chain, the refusal, the delete rule, `passMoved` timing); sync.md (the pass's `timing` column); connectors.md (interval Med times read through the resolver).

**Backlog:** claim B-981 when slice 1 starts; leave B-981 and B-938 in progress at the end (`med-intervals-3` and `-4` finish them), with a note of what landed.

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

**Blocks:** `med-intervals-3`.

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

**Blocks:** `med-intervals-3`.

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

**Blocks:** `med-intervals-3`.
