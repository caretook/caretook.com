import type {
  BatchDose,
  DoseDetails,
  DoseSlot,
  DueDose,
  DueDoses,
  DueDosesInput,
  PassLike,
} from "@caretook/data/schema";

import {
  doseSlotIdFor,
  dueDoses,
  intervalSlotFor,
  isIntervalPassSlot,
  scheduleWithPasses,
  slotIdReach,
  withBatchDoses,
} from "@caretook/data/schema";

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
 * What a scheduled dose logged at `dose.occurredAt` writes, as the server's
 * quick entry (`scheduledDose`) writes it: the slot `doseSlotFor` finds, read
 * with the doses this batch planned before it (`withBatchDoses`, so a second
 * dose on an interval chain answers the next instance), its med time and time,
 * and the slot's id (`doseSlotIdFor`) by the slot's own schedule as it was
 * then (a clock slot from before its med time became an interval keeps a clock
 * slot's id). Null for no slot (as needed, or off schedule).
 */
export const doseSlotWritten = (
  input: Omit<DueDosesInput, "passes"> & {
    passes?: readonly Pick<PassLike, "id" | "time" | "timing" | "deletedAt">[];
  },
  dose: Pick<DoseDetails, "medicationId" | "status"> & { occurredAt: string },
  batch: readonly BatchDose[] = [],
): { slot: DoseSlot; named: { passId: string | null; scheduledFor: string }; id: string | null } | null => {
  const at = new Date(dose.occurredAt);
  const slot = doseSlotFor(withBatchDoses(input, batch), dose, at);
  if (!slot) return null;
  const named = { passId: slot.passId, scheduledFor: slot.time };
  const passTime = input.passes?.find((p) => p.id === slot.passId && !p.deletedAt)?.time;
  const id = doseSlotIdFor(
    { medicationId: dose.medicationId, status: dose.status, occurredAt: at, slotAt: slot.at, ...named },
    { timeZone: input.timeZone, passTime, ...slotIdReach(slot.medication.schedule) },
  );
  return { slot, named, id };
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

type RepeatFields = Pick<DoseDetails, "status" | "amount" | "note" | "passId" | "scheduledFor">;

/**
 * Whether a dose about to be logged says what the dose already on its slot's
 * id says (the server's quick entry's repeat rule): the same answer for the
 * same slot (a row edited since to another answer or slot is not it); an
 * amount or note left out states nothing different, so it matches whatever is
 * recorded; one given must equal the recorded one. A repeat writes nothing: it
 * is the dose already there.
 */
export const repeatsDose = (
  { status, amount, note, passId, scheduledFor }: RepeatFields,
  recorded: Partial<RepeatFields>,
) =>
  recorded.status === status &&
  (recorded.passId ?? null) === (passId ?? null) &&
  (recorded.scheduledFor ?? null) === (scheduledFor ?? null) &&
  (!amount || amount === recorded.amount) &&
  (!note || note === recorded.note);
