# History: med-intervals-2

Finished-wave history moved out of [the plan](med-intervals-2-plan.md)'s _Status_ by `risa status-trim med-intervals-2`, the newest trim first.

## Trimmed 2026-11-29

**For later slices (slice 1's hand-off):** 3: `medicationPassContentZSchema` has no `timing`, so `update` would drop it; `passMoved` reads `timing: undefined` as unchanged, null as clock. 4: `timedSlots` hands `slotTimes` only id and time; a resolved schedule never goes through `normalizeSchedule` (null). 6 / `med-intervals-3`: device `withoutPass` call (`medications.sync.ts:394`), `toPass`, `PassRow`, `updatePass` carry no timing; booklet `schedule.tsx:123` drops interval Med times (B-1159 note).
