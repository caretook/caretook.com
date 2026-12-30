import { addDays } from "../core/entryTiming";
import { dayInZone, zonedInstant } from "../core/zonedDay";

// Which day's slot a dose naming a time is for: one rule for what a dose
// answers (`dueDoses`), its id (`doseSlotIdFor`) and giving a Med time by name.

const MINUTE = 60_000;

/** How far a dose reaches for its slot, in minutes: `dueDoses`'s default window. */
export const SLOT_REACH_MINUTES = 120;

/**
 * A time this far ahead on the dose's own day isn't what it's for, but the
 * night before's: a 20:00 dose given at 00:45, never one given at 07:00.
 */
const NIGHT_BEFORE_MINUTES = 16 * 60;

/** Whether a dose at `ms` naming `time`, with no slot of it near, is for the day before's. */
export const isForNightBefore = (ms: number, time: string, timeZone: string) =>
  zonedInstant(dayInZone(new Date(ms), timeZone), time, timeZone).getTime() - ms >
  NIGHT_BEFORE_MINUTES * MINUTE;

type SlotDayInput = {
  occurredAt: string | Date;
  /** The slot's time, "HH:MM" in the recipient's zone. */
  time: string;
  timeZone: string;
  windowMinutes?: number;
};

/** The day of a time's nearest moment within the window of a dose, or null with none. */
export const slotDayInReach = ({
  occurredAt,
  time,
  timeZone,
  windowMinutes = SLOT_REACH_MINUTES,
}: SlotDayInput) => {
  const at = new Date(occurredAt);
  const given = dayInZone(at, timeZone);
  let best: { day: string; off: number } | null = null;
  for (const day of [addDays(given, -1), given, addDays(given, 1)]) {
    const off = Math.abs(zonedInstant(day, time, timeZone).getTime() - at.getTime());
    if (off <= windowMinutes * MINUTE && (!best || off < best.off)) best = { day, off };
  }
  return best?.day ?? null;
};

/**
 * The recipient's day of the slot a dose at `occurredAt` is for: the day of
 * that time's nearest moment within the window, else the day it was given, or
 * the day before when its time is far ahead that day (`isForNightBefore`). The
 * same reach as the matching in `dueDoses`: a 23:30 dose given at 00:10 and a
 * 20:00 one given at 00:45 belong to last night, a 20:00 one given at 07:00 to
 * today.
 */
export const doseSlotDay = (input: SlotDayInput) => {
  const at = new Date(input.occurredAt);
  const given = dayInZone(at, input.timeZone);
  const isLastNight = isForNightBefore(at.getTime(), input.time, input.timeZone);
  return slotDayInReach(input) ?? (isLastNight ? addDays(given, -1) : given);
};
