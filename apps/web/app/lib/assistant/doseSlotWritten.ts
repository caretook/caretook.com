import type { DoseDetails, DoseSlot, DueDose, DueDoses, DueDosesInput } from "@caretook/data/schema";

import { dueDoses, intervalSlotFor, isIntervalPassSlot, scheduleWithPasses } from "@caretook/data/schema";

// The slot a dose logged by quick entry is written against, by the server's
// rule (its quick entry's `scheduledDose`, a connector's `slotWrittenFor`):
// the medication's nearest clock slot within the window, answered or not; on an
// interval, the instance the dose answers (`intervalSlotFor`, the server's own
// rule). The device's runner names it on the dose, and the cards check their
// warnings against it, so a line saves and warns as the server's quick entry
// does (an interval's warning reads its instance from the time). Client-safe
// and pure.

/**
 * The clock slot a dose of `medicationId` at `at` is written against: the
 * nearest of `due`'s slots within its window, answered or not, a round of an
 * interval med time aside. Null for none (as needed, an interval, or off
 * schedule): the dose stays unnamed.
 */
export const slotWrittenFor = (due: DueDoses, medicationId: string, at: Date): DoseSlot | null => {
  const off = (s: DoseSlot) => Math.abs(new Date(s.at).getTime() - at.getTime());
  return due.matched
    .filter(
      (s) =>
        s.medication.id === medicationId &&
        s.medication.schedule.type !== "interval" &&
        !isIntervalPassSlot(s) &&
        off(s) <= due.windowMinutes * 60_000,
    )
    .reduce<DoseSlot | null>((best, s) => (!best || off(s) < off(best) ? s : best), null);
};

/**
 * The slot a dose of `dose.medicationId` at `at` is written against, read from
 * what's due then (`input`, with `now` at `at`): on an interval schedule, an
 * interval Med time's too, the instance the server's quick entry names
 * (`intervalSlotFor`); else `slotWrittenFor`. Null for none.
 */
export const doseSlotFor = (
  input: DueDosesInput,
  dose: Pick<DoseDetails, "medicationId" | "status">,
  at: Date,
): DoseSlot | null => {
  const medication = input.medications.find((m) => m.id === dose.medicationId);
  const rule = medication && scheduleWithPasses(medication.schedule, input.passes ?? []);
  if (rule?.type !== "interval") return slotWrittenFor(dueDoses(input), dose.medicationId, at);
  const slotsWith = (doses: readonly DueDose[]) => {
    const due = dueDoses({ ...input, doses, now: at });
    return { ...due, matched: due.matched.filter((s) => s.medication.id === dose.medicationId) };
  };
  return intervalSlotFor(slotsWith, input.doses, rule, dose, at);
};

/**
 * What a dose writes to name the slot it's written against (`slotWrittenFor`),
 * as the Dose sheet names a slot: its med time and its time. Null for none.
 */
export const slotNameFor = (
  due: DueDoses,
  medicationId: string,
  at: Date,
): { passId: string | null; scheduledFor: string } | null => {
  const slot = slotWrittenFor(due, medicationId, at);
  return slot ? { passId: slot.passId, scheduledFor: slot.time } : null;
};

/**
 * Whether a dose about to be logged says what the dose already on its slot's
 * id says (the server's quick entry's repeat rule): an amount or note left out
 * states nothing different, so it matches whatever is recorded; one given must
 * equal the recorded one. A repeat writes nothing: it is the dose already there.
 */
export const repeatsDose = (
  { amount, note }: Pick<DoseDetails, "amount" | "note">,
  recorded: Pick<DoseDetails, "amount" | "note">,
) => (!amount || amount === recorded.amount) && (!note || note === recorded.note);
