import type { DoseSlot, DueDoses } from "./dueDoses";
import type { PassLike } from "./medicationPass";

import { addDays } from "../../../domain/core/entryTiming";
import { zonedInstant } from "../../../domain/core/zonedDay";
import { passKeyOf } from "./duePasses";
import { passLabel } from "./medicationPass";

// When a medication added today first comes due, for the times that had
// already passed when it was added: Today has no slot for them (so none reads
// as missed), and says when they start instead. Pure; data:unit tests it.

/** A Med time, or a medication at a time of its own, whose first dose is tomorrow. */
export type FirstDose = {
  /** Its slot's pass key (`passKeyOf`), unique among them. */
  key: string;
  /** The Med time's name, else the medication's. */
  name: string;
  /** "HH:MM" in the recipient's zone. */
  time: string;
  /** The moment it falls (ISO 8601). */
  at: string;
};

/**
 * The Med times, and the medications at a time of their own, with no slot
 * today only because they were added today after today's time, each with its
 * first time tomorrow, in time order (a Med time before a medication at the
 * same time, then by name). Not one that starts on a later day, a Med time
 * another medication has a slot in today, nor an interval's.
 */
export function firstDosesTomorrow(
  due: Pick<DueDoses, "day" | "slots" | "matched" | "timeZone">,
  passes: readonly Pick<PassLike, "id" | "name">[],
): FirstDose[] {
  const tomorrow = addDays(due.day, 1);
  // A Med time by its id, a medication at its own time by its own.
  const ownerOf = (slot: DoseSlot) => slot.passId ?? slot.medication.id;
  const today = new Set(due.slots.flatMap((s) => [ownerOf(s), s.medication.id]));
  const addedTooLate = ({ medication, time }: DoseSlot) =>
    !!medication.createdAt &&
    new Date(medication.createdAt) > zonedInstant(due.day, time, due.timeZone) &&
    !(medication.startedOn && medication.startedOn > due.day);

  // `matched` is in time order, so an owner's first is its earliest.
  const first = new Map<string, DoseSlot>();
  for (const slot of due.matched) {
    if (slot.day !== tomorrow || slot.state !== "upcoming") continue;
    if (slot.medication.schedule.type === "interval") continue;
    const owner = ownerOf(slot);
    if (!first.has(owner) && !today.has(owner) && addedTooLate(slot)) first.set(owner, slot);
  }
  const passOf = (slot: DoseSlot) => passes.find((p) => p.id === slot.passId);
  const named = [...first.values()].map((slot) => {
    const pass = passOf(slot);
    return { slot, name: pass ? passLabel(pass) : slot.medication.name };
  });
  return named
    .sort(
      (a, b) =>
        a.slot.at.localeCompare(b.slot.at) ||
        Number(!a.slot.passId) - Number(!b.slot.passId) ||
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    )
    .map(({ slot, name }) => ({ key: passKeyOf(slot), name, time: slot.time, at: slot.at }));
}
