import type { AppError, DosePushGroup } from "@caretook/data";

import {
  calendarReminderService,
  dueDosesService,
  isError,
  logError,
  newError,
  pushSubscriptionService,
  SYSTEM_USER,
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

/** Queue one group's pings due at `now`; adds the queued rows' ids to `ids`. */
const queueGroup = async (group: DosePushGroup, now: Date, ids: string[]): Promise<AppError | null> => {
  const { groupId, timeZone, members } = group;
  const loaded = await dueDosesService.loadDueDoses({ authUser: SYSTEM_USER }, { groupId, timeZone, now });
  if (isError(loaded)) return loaded;
  for (const send of planDosePushes(loaded.due, now)) {
    for (const member of members.filter((m) => m[send.kind])) {
      const queued = await notifyPush({
        userId: member.userId,
        name: send.kind === "due" ? "doseDue" : "doseUnmarked",
        ...dosePushText(send, timeZone, emailWords(member.language)),
        // Today's medications.
        path: `/app/groups/${groupId}/medications/schedule`,
        tag: pushTag(groupId, send.at),
        idempotencyKey: dosePushKey({ userId: member.userId, groupId, kind: send.kind, at: send.at }),
        expiresAt: send.expiresAt,
      });
      if (isError(queued)) return queued;
      if (queued.created) ids.push(queued.id);
    }
  }
  return null;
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
  for (const group of groups) {
    const members = group.members.filter((m) => reachable.has(m.userId));
    if (!members.length) continue;
    result.groups++;
    const problem = await queueGroup({ ...group, members }, now, result.ids).catch((error: unknown) => error);
    if (!problem) continue;
    failed++;
    logError("dose pings: a group's couldn't be queued", problem, { recordId: group.groupId });
  }
  result.queued = result.ids.length;
  if (deliver) deliverSoon(result.ids);
  return failed ? newError({ code: "dosePush:groupsFailed" }) : result;
};
