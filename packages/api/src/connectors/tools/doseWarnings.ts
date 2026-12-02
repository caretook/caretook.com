import type { AppError, DueDose, DueMedication } from "@caretook/data";
import type { ToolContext } from "../registry";

import {
  dueDoses,
  isError,
  medicationPassService,
  medicationService,
  normalizeSchedule,
  scheduleWithPasses,
  timelineEntryService,
} from "@caretook/data";
import { doseWarnings, doseWarningText, type PlannedDose } from "@caretook/data/schema";
import { addDays, dayInZone, dueFeedWindow, isDueFeedMedication } from "@caretook/data/domain";
import { entriesBetween } from "./readSupport";
import { asMember } from "./shared";

/**
 * The group's due doses now in the recipient's zone, as the device reads them
 * (`dueFeedWindow`): doses since yesterday began, each interval medication's
 * answers before then, and the schedule changes.
 */
const loadDue = async (ctx: ToolContext, timeZone: string) => {
  const meds = await medicationService.list(asMember(ctx), { groupId: ctx.groupId });
  if (isError(meds)) return meds;
  const passes = await medicationPassService.list(asMember(ctx), {
    groupId: ctx.groupId,
    includeDeleted: true,
  });
  if (isError(passes)) return passes;

  const feed = dueFeedWindow(dayInZone(ctx.now, timeZone), timeZone);
  const from = feed.answersBefore.toISOString();
  const entries = await entriesBetween(ctx, { kinds: ["dose"], from });
  if (isError(entries)) return entries;
  const changes = await timelineEntryService.scheduleChanges(asMember(ctx), {
    groupId: ctx.groupId,
    from: feed.changesFrom.toISOString(),
  });
  if (isError(changes)) return changes;

  const medications = meds.data.filter(isDueFeedMedication).flatMap((m): DueMedication[] => {
    const schedule = normalizeSchedule(m.schedule);
    if (!schedule) return [];
    return [
      {
        id: m.id,
        name: m.name,
        strength: m.strength,
        dose: m.dose,
        schedule: scheduleWithPasses(schedule, passes.data),
        status: m.status,
        deletedAt: m.deletedAt,
        createdAt: m.createdAt,
        startedOn: m.startedOn,
        stoppedOn: m.stoppedOn,
      },
    ];
  });
  const doses = entries.flatMap((e): DueDose[] => {
    const details = e.details as DueDose["details"] | null;
    if (!details?.medicationId) return [];
    // ISO, as the last answers are: the core orders doses by the text.
    return [{ id: e.id, occurredAt: new Date(e.occurredAt).toISOString(), details, createdBy: e.createdBy }];
  });
  const lastAnswers = await timelineEntryService.lastAnswers(asMember(ctx), {
    groupId: ctx.groupId,
    medications,
    before: from,
    dosesFrom: feed.dosesFrom.toISOString(),
  });
  if (isError(lastAnswers)) return lastAnswers;

  return dueDoses({ medications, passes: passes.data, doses, lastAnswers, changes, now: ctx.now, timeZone });
};

/**
 * The Dose sheet's warnings on a dose about to be logged, in its words: its
 * slot already given, an as-needed day at its maximum, a least gap not yet
 * passed. Only a given dose from yesterday on in the recipient's zone (the
 * days the due doses cover) is checked; read before the dose is saved.
 */
export const doseWarningNotices = async (
  ctx: ToolContext,
  timeZone: string,
  planned: PlannedDose,
): Promise<string[] | AppError> => {
  if (planned.status !== "given") return [];
  const at = planned.occurredAt ? new Date(planned.occurredAt) : ctx.now;
  if (dayInZone(at, timeZone) < addDays(dayInZone(ctx.now, timeZone), -1)) return [];
  const due = await loadDue(ctx, timeZone);
  if (isError(due)) return due;
  return doseWarnings(due, planned, ctx.now).map((w) => doseWarningText(w, timeZone));
};
