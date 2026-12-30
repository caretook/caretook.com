import type { DoseSlot, DueDose, DueDosesInput } from "./dueDoses";
import type { DoseStatus } from "./medication";
import type { PassLike } from "./medicationPass";
import type { DoseInput } from "./duePasses";

import { doseSlotDay } from "../../../domain/medications/slotDay";
import { dueDoses, isIntervalPassSlot } from "./dueDoses";
import { duePasses, passKeyOf, passLogIdFor, slotDose } from "./duePasses";

// What one medication's Given, Skipped or Refused on a card logs when the
// moment belongs to another day's slot than the card's: at 00:45, tonight's
// 20:00 card logs last night's dose, so the card stays open. The control says
// which slot was logged, and a second tap writes nothing and says why. Pure;
// web:unit tests it.

export type SlotTap =
  /** Log `dose`. `other` is the slot it answers when that isn't the card's own. */
  | { type: "log"; dose: DoseInput; other: DoseSlot | null }
  /** Nothing to log: `slot`, the one it's for, is already answered (`status`). */
  | { type: "answered"; slot: DoseSlot; status: DoseStatus }
  /** Nothing to log: no slot is near, and the card's own is too far ahead. */
  | { type: "tooEarly" };

const PLANNED = "planned:tap";

const isSame = (a: DoseSlot, b: DoseSlot) =>
  a.medication.id === b.medication.id && a.at === b.at && a.passId === b.passId;

/** The slot (of `matched`) a dose logged at `input.now` would answer, or null. */
const answeredBy = (input: DueDosesInput, { slotAt: _, ...details }: DoseInput) => {
  const dose: DueDose = {
    id: PLANNED,
    occurredAt: input.now.toISOString(),
    details,
  };
  return dueDoses({ ...input, doses: [...input.doses, dose] }).matched.find((s) => s.dose?.id === PLANNED);
};

/**
 * What a tap on `slot` logs at `input.now`. A slot whose day the moment is for
 * (`doseSlotDay`), and every interval one, is logged as it is (`slotDose`).
 * Otherwise the engine, read again with the dose, says which slot it answers:
 * that one is logged, in its own round, unless it was answered already (a
 * given dose still replaces a skip or refusal). A later day's is logged only
 * within the window, never a morning dose hours ahead from a card left on
 * screen since yesterday.
 */
export function slotTap(
  input: DueDosesInput,
  passes: readonly Pick<PassLike, "id" | "name">[],
  slot: DoseSlot,
  status: DoseStatus,
  { note, passLogId }: { note?: string | null; passLogId?: string | null } = {},
): SlotTap {
  const own = slotDose(slot, status, { note, passLogId });
  const { schedule } = slot.medication;
  // A clock pass's slot keeps its medication's schedule as it is now, which may be an interval.
  const isInterval = schedule.type === "interval" && (!slot.passId || isIntervalPassSlot(slot));
  const { now, timeZone, windowMinutes } = input;
  const day = doseSlotDay({ occurredAt: now, time: slot.time, timeZone, windowMinutes });
  if (isInterval || day === slot.day) return { type: "log", dose: own, other: null };

  const due = dueDoses(input);
  const hit = answeredBy(input, own);
  if (hit && isSame(hit, slot)) return { type: "log", dose: own, other: null };
  // One a stop was set back over is in the reading only once a dose answers it.
  const target = hit
    ? (due.matched.find((s) => isSame(s, hit)) ?? { ...hit, dose: null })
    : due.matched.find(
        (s) =>
          s.medication.id === slot.medication.id &&
          s.day === day &&
          (slot.passId ? s.passId === slot.passId : s.time === slot.time),
      );
  const aheadMs = target ? new Date(target.at).getTime() - now.getTime() : 0;
  if (!target || (target.day > slot.day && aheadMs > due.windowMinutes * 60_000)) return { type: "tooEarly" };
  if (target.dose) {
    const before = target.dose.details.status;
    const replaces = !!hit && status === "given" && before !== "given";
    if (!replaces) return { type: "answered", slot: target, status: before };
  }
  if (!hit) return { type: "tooEarly" };

  const round = duePasses(
    {
      slots: [target, ...due.matched.filter((s) => !isSame(s, target))].filter(
        (s) => s.day === target.day && passKeyOf(s) === passKeyOf(target),
      ),
    },
    passes,
  )[0];
  const joined = target.passId && round ? passLogIdFor(round) : null;
  const named = slotDose(target, status, { note, passLogId: joined });
  // By its own time, unless a Med time moved since makes that another slot's.
  const again = answeredBy(input, named);
  const dose = again && isSame(again, target) ? named : { ...named, scheduledFor: slot.time };
  return { type: "log", dose, other: target };
}
