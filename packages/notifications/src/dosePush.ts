import type { AppError } from "@caretook/data";

import {
  calendarReminderService,
  dueDosesService,
  isError,
  logError,
  newError,
  pushSubscriptionService,
  retryOnDeadlock,
  SYSTEM_USER,
  withTransaction,
} from "@caretook/data";
import { dosePushKey, dosePushText, planDosePushes } from "@caretook/data/domain";
import { createHash } from "node:crypto";
import { deliverSoon } from "./outbox";
import { notifyPush } from "./push/outboxPush";
import { emailWords } from "./render";

// The dose pings, the calendar cron's step after the event reminders. Each
// run asks what is due now (`planDosePushes`) in every group where a member
// with a device wants to know, and queues one push per member, moment and
// kind. It keeps no last run: the outbox's unique key makes a repeat queue
// nothing, and a missed run mends itself at the next. A row holds a time and
// a link, never a medication, a dose or a name.

export type DosePushSweepResult = {
  /** Groups whose due doses were read. */
  groups: number;
  queued: number;
  /** This run's queued outbox rows (delivered at its end unless `deliver: false`). */
  ids: string[];
};

/**
 * One tag per group and moment, the same for both kinds, so "Not marked yet"
 * replaces "Due" on the device. A digest, so it names nothing.
 */
const pushTag = (groupId: string, at: string) =>
  createHash("sha256").update(`${groupId}|${at}`).digest("base64url").slice(0, 24);

/**
 * Queue one group's pings due at `now`, all or none: the queued rows' ids.
 * Who gets them is read again under a lock once what is due is known, so a
 * switch turned off or a member gone meanwhile gets none. Run again after a
 * deadlock: an account's deletion locks its row, then its groups, and this the
 * group, then (the queued row's foreign key) the member's.
 */
const queueGroup = async (
  groupId: string,
  timeZone: string,
  reachable: ReadonlySet<string>,
  now: Date,
): Promise<string[] | AppError> => {
  const loaded = await dueDosesService.loadDueDoses({ authUser: SYSTEM_USER }, { groupId, timeZone, now });
  if (isError(loaded)) return loaded;
  const sends = planDosePushes(loaded.due, now);
  if (!sends.length) return [];
  return retryOnDeadlock(() =>
    withTransaction(async (tx) => {
      const group = await calendarReminderService.holdDosePushGroup(tx, groupId);
      if (isError(group)) return group;
      const members = group?.members.filter((m) => reachable.has(m.userId)) ?? [];
      const ids: string[] = [];
      for (const send of sends) {
        for (const member of members.filter((m) => m[send.kind])) {
          const queued = await notifyPush({
            userId: member.userId,
            name: send.kind === "due" ? "doseDue" : "doseUnmarked",
            ...dosePushText(send, timeZone, emailWords(member.language)),
            // Today's medications; the group route sends an easy role on to their timeline.
            path: `/app/groups/${groupId}/medications/schedule`,
            tag: pushTag(groupId, send.at),
            idempotencyKey: dosePushKey({ userId: member.userId, groupId, kind: send.kind, at: send.at }),
            expiresAt: send.expiresAt,
            tx,
          });
          if (isError(queued)) return queued;
          if (queued.created) ids.push(queued.id);
        }
      }
      return ids;
    }),
  );
};

/**
 * One run: queue and deliver the dose pings due at `now`. A group that fails
 * is logged by its id and the others go on; the answer is then an error, so
 * the cron's run reads as failed.
 */
export const sweepDosePush = async ({
  now = new Date(),
  deliver = true,
}: { now?: Date; deliver?: boolean } = {}): Promise<DosePushSweepResult | AppError> => {
  const groups = await calendarReminderService.dosePushInputs();
  if (isError(groups)) return groups;
  const wanting = [...new Set(groups.flatMap((g) => g.members.map((m) => m.userId)))];
  const reachable = await pushSubscriptionService.withReminderDevices(wanting);
  if (isError(reachable)) return reachable;

  const result: DosePushSweepResult = { groups: 0, queued: 0, ids: [] };
  let failed = 0;
  for (const { groupId, timeZone, members } of groups) {
    if (!members.some((m) => reachable.has(m.userId))) continue;
    result.groups++;
    try {
      const queued = await queueGroup(groupId, timeZone, reachable, now);
      if (isError(queued)) throw queued;
      result.ids.push(...queued);
    } catch (problem) {
      failed++;
      logError("dose pings: a group's couldn't be queued", problem, { recordId: groupId });
    }
  }
  result.queued = result.ids.length;
  if (deliver) deliverSoon(result.ids);
  return failed ? newError({ code: "dosePush:groupsFailed" }) : result;
};
