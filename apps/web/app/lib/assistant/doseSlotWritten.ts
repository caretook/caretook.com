import type { DoseDetails, DoseSlot, DueDoses } from "@caretook/data/schema";

import { isIntervalPassSlot } from "@caretook/data/schema";

// The slot a dose logged by quick entry is written against, by the server's
// rule (its quick entry's `scheduledDose`, a connector's `slotWrittenFor`):
// the medication's nearest clock slot within the window, answered or not. The
// device's runner names it on the dose, and the cards check their warnings
// against it, so a line saves and warns as the server's quick entry does.
// Client-safe and pure.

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
