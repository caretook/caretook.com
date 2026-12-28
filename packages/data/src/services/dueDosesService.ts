import type { DueDose, DueDoses, DueDosesInput, DueMedication, MedicationPass } from "../db/schema";
import type { AppError } from "../errors";
import type { ServiceContext } from "./types";

import { dueDoses, medicationStrength, normalizeSchedule, scheduleWithPasses } from "../db/schema";
import { dayInZone, dueFeedWindow, isDueFeedMedication } from "../domain";
import { isError } from "../errors";
import * as medicationPassService from "./medicationPassService";
import * as medicationService from "./medicationService";
import * as timelineEntryService from "./timelineEntryService";

// A group's due doses on the server, read once for everyone who asks: the
// assistants' tools as their member, the dose pings as the system. Not a
// model service: it loads what the shared core (`dueDoses`) reads.

/** What the due doses were read from, the passes whole (names too). */
export type LoadedDueDosesInput = DueDosesInput & { passes: MedicationPass[] };

/** Doses read a page at a time. */
const DOSE_PAGE = 200;

/** Every live dose from `from` on: all its pages, since one left out would read as not given. */
const dosesFrom = async (ctx: ServiceContext, groupId: string, from: string) => {
  const doses: DueDose[] = [];
  let cursor: string | null = null;
  do {
    const page = await timelineEntryService.list(ctx, {
      groupId,
      kinds: ["dose"],
      from,
      cursor,
      limit: DOSE_PAGE,
      skipDocumentText: true,
    });
    if (isError(page)) return page;
    for (const e of page.data) {
      const details = e.details as DueDose["details"] | null;
      if (!details?.medicationId) continue;
      // ISO, as the last answers are: the core orders doses by the text.
      doses.push({
        id: e.id,
        occurredAt: new Date(e.occurredAt).toISOString(),
        details,
        createdBy: e.createdBy,
      });
    }
    cursor = page.nextCursor;
  } while (cursor);
  return doses;
};

/**
 * What's due in `groupId` at `now`, in the recipient's `timeZone`, read as the
 * device reads it (`dueFeedWindow`): doses since yesterday began, each interval
 * medication's answers before then, and the schedule changes; with the `input`
 * it was read from. In the actor's scope, and in `ctx.tx` when there is one.
 */
export const loadDueDoses = async (
  ctx: ServiceContext,
  { groupId, timeZone, now }: { groupId: string; timeZone: string; now: Date },
): Promise<{ due: DueDoses; input: LoadedDueDosesInput } | AppError> => {
  const meds = await medicationService.list(ctx, { groupId });
  if (isError(meds)) return meds;
  const passes = await medicationPassService.list(ctx, { groupId, includeDeleted: true });
  if (isError(passes)) return passes;

  const feed = dueFeedWindow(dayInZone(now, timeZone), timeZone);
  const from = feed.answersBefore.toISOString();
  const doses = await dosesFrom(ctx, groupId, from);
  if (isError(doses)) return doses;
  const changes = await timelineEntryService.scheduleChanges(ctx, {
    groupId,
    from: feed.changesFrom.toISOString(),
  });
  if (isError(changes)) return changes;

  // Stopped ones too, as the device takes them: their doses answered an interval med time's rounds.
  const medications = meds.data.filter(isDueFeedMedication).flatMap((m): DueMedication[] => {
    const schedule = normalizeSchedule(m.schedule);
    if (!schedule) return [];
    return [
      {
        id: m.id,
        name: m.name,
        strength: medicationStrength(m),
        ingredients: m.ingredients,
        dose: m.dose,
        // As stored, as the app and the save read it: a day before its Med time changed keeps its clock slot.
        schedule,
        status: m.status,
        deletedAt: m.deletedAt,
        createdAt: m.createdAt,
        startedOn: m.startedOn,
        stoppedOn: m.stoppedOn,
      },
    ];
  });
  const lastAnswers = await timelineEntryService.lastAnswers(ctx, {
    groupId,
    // The chains are the med times', so these are read through them.
    medications: medications.map((m) => ({ ...m, schedule: scheduleWithPasses(m.schedule, passes.data) })),
    before: from,
    dosesFrom: feed.dosesFrom.toISOString(),
  });
  if (isError(lastAnswers)) return lastAnswers;

  const input: LoadedDueDosesInput = {
    medications,
    passes: passes.data,
    doses,
    lastAnswers,
    changes,
    now,
    timeZone,
  };
  return { due: dueDoses(input), input };
};
