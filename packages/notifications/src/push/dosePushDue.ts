import type { AppError, notificationOutboxSchema as outbox } from "@caretook/data";

import { calendarReminderService, dueDosesService, isError, SYSTEM_USER } from "@caretook/data";
import { isDosePushOpen, readDosePushKey } from "@caretook/data/domain";

// Whether a dose ping delivered late still has something to say. It is queued
// while its dose is open and sent at once; a retry, or a send the cron had to
// pick up, can come up to two hours later, the dose given by then.

/** The skip reason of a dose ping whose doses were all answered, or that its member no longer wants. */
export const DOSE_NOT_DUE = "doseNotDue";

/** A first send this soon after the ping was queued trusts the sweep's own reading. */
const FRESH_MS = 60_000;

type Row = Pick<typeof outbox.$inferSelect, "idempotencyKey" | "attempts" | "createdAt">;

/**
 * May the claimed push `row` still go? Anything but a dose ping may, and so may
 * one being sent for the first time just after it was queued. Any other is
 * asked of the group's due doses as they are now: a dose at its moment is still
 * open, and its member still wants that kind.
 */
export const isPushStillDue = async (row: Row, now = new Date()): Promise<boolean | AppError> => {
  const ping = readDosePushKey(row.idempotencyKey);
  if (!ping) return true;
  if (row.attempts <= 1 && now.getTime() - Date.parse(row.createdAt) < FRESH_MS) return true;
  const { groupId, userId, kind, at } = ping;
  const group = await calendarReminderService.dosePushGroup(groupId);
  if (isError(group)) return group;
  if (!group?.members.some((m) => m.userId === userId && m[kind])) return false;
  const loaded = await dueDosesService.loadDueDoses(
    { authUser: SYSTEM_USER },
    { groupId, timeZone: group.timeZone, now },
  );
  return isError(loaded) ? loaded : isDosePushOpen(loaded.due, at);
};
