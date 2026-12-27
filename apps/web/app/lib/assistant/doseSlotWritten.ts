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
import { doseSlotDay } from "@caretook/data/domain";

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

/** An instant to the minute, as a slot's moment is compared. */
const minute = (iso: string) => Math.floor(new Date(iso).getTime() / 60_000);

/**
 * The id of the slot a dose already names (the Dose sheet's: its med time or
 * time, an interval one's moment), as `doseSlotWritten` gives it: by the
 * slot's own schedule as it was then, so a backdated dose from before its med
 * time changed timing takes the id the server's quick entry gives it.
 * Null for a round of its med time from while that was on an interval, now
 * that it's on a clock time: `doseSlotFor` skips such a round, so the server's
 * quick entry names no slot and the dose takes a random id. Undefined when
 * what was due then (`input`) has no such slot nearest the dose: the caller
 * reads the schedule as it is now.
 */
export const namedSlotId = (
  input: Parameters<typeof doseSlotWritten>[0],
  dose: Pick<DoseDetails, "medicationId" | "status" | "passId" | "scheduledFor"> & {
    occurredAt: string;
    slotAt?: string;
  },
): string | null | undefined => {
  const written = doseSlotWritten(input, dose);
  if (written) {
    const { slot } = written;
    const sameName = dose.passId
      ? slot.passId === dose.passId
      : !slot.passId && slot.time === (dose.scheduledFor ?? null);
    const byMoment = slotIdReach(slot.medication.schedule).byMoment;
    const sameMoment = !byMoment || (dose.slotAt ? minute(dose.slotAt) === minute(slot.at) : true);
    if (sameName && sameMoment) return written.id;
  }
  return skippedRound(input, dose) ? null : undefined;
};

/**
 * Whether the slot a dose names is a round of its med time from while that
 * was on an interval (`isIntervalPassSlot`, read from what was due then),
 * while the med time is now on a clock time: a slot `doseSlotFor` skips.
 */
const skippedRound = (
  input: Parameters<typeof doseSlotWritten>[0],
  dose: Pick<DoseDetails, "medicationId" | "passId" | "scheduledFor"> & { slotAt?: string },
) => {
  if (!dose.passId) return false;
  const medication = input.medications.find((m) => m.id === dose.medicationId);
  if (!medication || scheduleWithPasses(medication.schedule, input.passes ?? []).type === "interval")
    return false;
  return dueDoses(input).matched.some(
    (s) =>
      s.medication.id === dose.medicationId &&
      s.passId === dose.passId &&
      isIntervalPassSlot(s) &&
      (dose.slotAt ? minute(dose.slotAt) === minute(s.at) : s.time === (dose.scheduledFor ?? null)),
  );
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
 * Whether a dose at `occurredAt` found on a slot's id is that slot's day's: an
 * app version from before `isForNightBefore` wrote last night's dose, given
 * after midnight, on tonight's id. An interval slot's id is its moment's.
 */
export const isOnSlotDay = (slot: DoseSlot, occurredAt: string, timeZone: string) =>
  !!slotIdReach(slot.medication.schedule).byMoment ||
  doseSlotDay({ occurredAt, time: slot.time, timeZone }) === slot.day;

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
