import { dayInZone, startOfDay } from "../core/zonedDay";

/**
 * When a medication's "started" entry happened, in the recipient's zone: the
 * start of the day it started, before or after the day it was added
 * (`addedAt`, ISO 8601); with no start day, a stopped one's stop day when
 * that was before the add; else (the add day, or no day) the add itself. The
 * device and the server both date it here, on the add and when the start day
 * is edited, so their copies agree; its id stays the add's
 * (`medicationChangeId`).
 */
export const startedEntryTime = (
  medication: { status?: string | null; startedOn?: string | null; stoppedOn?: string | null },
  addedAt: string,
  timeZone: string,
): string => {
  const addDay = dayInZone(new Date(addedAt), timeZone);
  const stopped = medication.status === "current" ? null : medication.stoppedOn;
  const day = medication.startedOn ?? (stopped && stopped < addDay ? stopped : null);
  if (!day || day === addDay) return addedAt;
  return startOfDay(day, timeZone).toISOString();
};
