import { dayInZone, startOfDay } from "../core/zonedDay";

/**
 * When a new medication's "started" entry happened: the start of the day it
 * started (a past one with no start day: the day it stopped), in the
 * recipient's zone, when that day is before the day it was added (`addedAt`,
 * ISO 8601); else the add itself. The device and the server both date it
 * here, so their copies agree; its id stays the add's (`medicationChangeId`).
 */
export const startedEntryTime = (
  medication: { status?: string | null; startedOn?: string | null; stoppedOn?: string | null },
  addedAt: string,
  timeZone: string,
): string => {
  const day = medication.startedOn ?? (medication.status === "current" ? null : medication.stoppedOn);
  if (!day || day >= dayInZone(new Date(addedAt), timeZone)) return addedAt;
  return startOfDay(day, timeZone).toISOString();
};
