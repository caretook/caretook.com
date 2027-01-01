import type { MedicationSchedule, PassLike, ScheduleSlot } from "@caretook/data/schema";

import { USUAL_TIMES } from "@caretook/data/domain";
import { isPassSlot, MEDICATION_PASS_LIMITS, passNameKey } from "@caretook/data/schema";

// "When it's taken" as times of day to tap (`SchedulePills`, `ScheduleStrip`): which of the
// group's med times each one means, or the time it makes. Pure.

/** The times of day, in the day's order. */
export const PILLS = ["morning", "noon", "evening", "bedtime"] as const;
export type Pill = (typeof PILLS)[number];

/** The clock time each means where the group has no med time of its name: the usual ones, kept in one place. */
export const PILL_TIMES: Record<Pill, string> = USUAL_TIMES;

/**
 * Each one's name in every language the app has (`medications.pills` in the
 * catalogs, which a test holds these to): a group's med time may have been
 * named in either, whatever language this device shows.
 */
export const PILL_NAMES: Record<Pill, readonly string[]> = {
  morning: ["Morning", "Mañana"],
  noon: ["Noon", "Mediodía"],
  evening: ["Evening", "Noche"],
  bedtime: ["Bedtime", "Al acostarse"],
};

/** The live med time of its name at a clock time: the one a chosen time of day posts. */
const clockPass = (same: readonly PassLike[]) => same.find((p) => !p.timing);

const named = (pill: Pill, passes: readonly PassLike[]) =>
  passes.filter(
    (p) => !p.deletedAt && PILL_NAMES[pill].some((name) => passNameKey(name) === passNameKey(p.name)),
  );

/**
 * What a chosen time of day posts: the group's med time, a new med time to
 * make with the medication (`name`), or a plain clock time (`name` empty).
 */
export type PillSlot = { passId: string } | { time: string; name: string };

/**
 * The slots for the chosen times of day. Each is the group's live med time of
 * its name (in either language) at a clock time; else a new one of that name,
 * in this device's words (`labels`), at its usual time. It is a plain time,
 * with no name, where a new med time would be refused: the group has all it
 * may have, or a med time already has the name but is every few hours or as
 * needed, which a time of day can't mean.
 */
export function pillSlots(
  chosen: readonly Pill[],
  passes: readonly PassLike[],
  labels: Record<Pill, string>,
): Record<Pill, PillSlot | undefined> {
  let room = MEDICATION_PASS_LIMITS.live - passes.filter((p) => !p.deletedAt).length;
  const slots: Partial<Record<Pill, PillSlot>> = {};
  for (const pill of PILLS) {
    if (!chosen.includes(pill)) continue;
    const same = named(pill, passes);
    const at = clockPass(same);
    if (at) slots[pill] = { passId: at.id };
    else if (same.length > 0 || room <= 0) slots[pill] = { time: PILL_TIMES[pill], name: "" };
    else {
      room -= 1;
      slots[pill] = { time: PILL_TIMES[pill], name: labels[pill] };
    }
  }
  return slots as Record<Pill, PillSlot | undefined>;
}

/** What the times of day show of a schedule. */
export type PillChoice = { pills: readonly Pill[]; asNeeded: boolean };

/**
 * The whole schedule a choice says, and the med times to make with it (each
 * already named by its slot): nothing chosen is unknown, As needed has no
 * limits, and each time of day is its `pillSlots` slot. `pillChoice` reads
 * it back.
 */
export function pillSchedule(
  { pills, asNeeded }: PillChoice,
  passes: readonly PassLike[],
  labels: Record<Pill, string>,
  newId: () => string = () => crypto.randomUUID(),
): { schedule: MedicationSchedule; passes: { id: string; name: string; time: string }[] } {
  if (asNeeded) return { schedule: { type: "asNeeded" }, passes: [] };
  if (!pills.length) return { schedule: { type: "unknown" }, passes: [] };
  const made: { id: string; name: string; time: string }[] = [];
  const chosen = pillSlots(pills, passes, labels);
  const slots = PILLS.flatMap((pill): ScheduleSlot[] => {
    const slot = chosen[pill];
    if (!slot) return [];
    if ("passId" in slot) return [slot];
    if (!slot.name) return [{ time: slot.time }];
    const id = newId();
    made.push({ id, name: slot.name, time: slot.time });
    return [{ passId: id }];
  });
  return { schedule: { type: "scheduled", slots }, passes: made };
}

/**
 * A schedule as times of day, or null when they can't show it: every few
 * hours, as needed with a limit or a med time, an amount of its own on a time, a med time
 * that is no time of day (or that `pillSlots` wouldn't post for it, another having the name too), or a clock time that isn't one's usual time. None
 * (a new medication) and unknown are nothing chosen.
 */
export function pillChoice(
  schedule: MedicationSchedule | null,
  passes: readonly PassLike[],
): PillChoice | null {
  if (!schedule || schedule.type === "unknown") return { pills: [], asNeeded: false };
  if (schedule.type === "asNeeded")
    return Object.keys(schedule).length === 1 ? { pills: [], asNeeded: true } : null;
  if (schedule.type !== "scheduled") return null;
  const pills = new Set<Pill>();
  for (const slot of schedule.slots) {
    if (slot.amount) return null;
    const pill = isPassSlot(slot)
      ? PILLS.find((p) => clockPass(named(p, passes))?.id === slot.passId)
      : PILLS.find((p) => PILL_TIMES[p] === slot.time && !clockPass(named(p, passes)));
    if (!pill || pills.has(pill)) return null;
    pills.add(pill);
  }
  return { pills: PILLS.filter((p) => pills.has(p)), asNeeded: false };
}
