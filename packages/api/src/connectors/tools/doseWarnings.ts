import type { AppError, DueDose, DueDosesInput, DueMedication } from "@caretook/data";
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
import {
  asNeededRounds,
  doseWarnings,
  doseWarningText,
  hasNoSlot,
  intervalSlotFor,
  isIntervalPassSlot,
  medicationTitle,
  type AsNeededRound,
  type DoseSlot,
  type DueDoses,
  type PlannedDose,
} from "@caretook/data/schema";
import { addDays, dayInZone, dueFeedWindow, isDueFeedMedication, titledWarning } from "@caretook/data/domain";
import { entriesBetween } from "./readSupport";
import { asMember } from "./shared";

/**
 * The group's due doses now in the recipient's zone, as the device reads them
 * (`dueFeedWindow`): doses since yesterday began, each interval medication's
 * answers before then, and the schedule changes; with what they're read from.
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

  // By the stored schedule, not the one its med time gives it: what the write reads.
  const slotless = new Set(
    meds.data.flatMap((m) => {
      const schedule = normalizeSchedule(m.schedule);
      return schedule && hasNoSlot(schedule) ? [m.id] : [];
    }),
  );

  const input: DueDosesInput = {
    medications,
    passes: passes.data,
    doses,
    lastAnswers,
    changes,
    now: ctx.now,
    timeZone,
  };
  return { due: dueDoses(input), input, slotless };
};

/**
 * The slot a dose of `dose.medicationId` at `at` is written against, as the
 * write finds it (`assistantActionService`'s `scheduledDose`): on an interval
 * schedule, an interval med time's too, the instance the dose answers
 * (`intervalSlotFor`, read from what's due at `at`); else the medication's
 * nearest clock slot within the window, answered or not, a round of an
 * interval med time aside. Null for none (as needed, or off schedule).
 */
const slotWrittenFor = (
  { due, input }: { due: DueDoses; input: DueDosesInput },
  dose: Pick<PlannedDose, "medicationId" | "status">,
  at: Date,
): DoseSlot | null => {
  const rule = input.medications.find((m) => m.id === dose.medicationId)?.schedule;
  if (rule?.type === "interval") {
    const slotsWith = (doses: readonly DueDose[]) => {
      const then = dueDoses({ ...input, doses, now: at });
      return { ...then, matched: then.matched.filter((s) => s.medication.id === dose.medicationId) };
    };
    return intervalSlotFor(slotsWith, input.doses, rule, dose, at);
  }
  const off = (s: DoseSlot) => Math.abs(new Date(s.at).getTime() - at.getTime());
  return due.matched
    .filter(
      (s) =>
        s.medication.id === dose.medicationId &&
        s.medication.schedule.type !== "interval" &&
        !isIntervalPassSlot(s) &&
        off(s) <= due.windowMinutes * 60_000,
    )
    .reduce<DoseSlot | null>((best, s) => (!best || off(s) < off(best) ? s : best), null);
};

/**
 * The Dose sheet's warnings on a dose about to be logged, in its words: its
 * slot already given, an as-needed day at its maximum, a least gap not yet
 * passed. Only a given dose from yesterday on in the recipient's zone (the
 * days the due doses cover) is checked; read before the dose is saved. A
 * dose that names no slot is checked as the slot it will be written against,
 * so one between a given slot and an open one warns when it's recorded
 * against the given one. A medication as needed or unknown now is written
 * with no slot, so none of its slots was "already given", on a day before
 * that change too.
 */
export const doseWarningNotices = async (
  ctx: ToolContext,
  timeZone: string,
  planned: PlannedDose,
): Promise<string[] | AppError> => {
  if (planned.status !== "given") return [];
  const at = planned.occurredAt ? new Date(planned.occurredAt) : ctx.now;
  if (dayInZone(at, timeZone) < addDays(dayInZone(ctx.now, timeZone), -1)) return [];
  const loaded = await loadDue(ctx, timeZone);
  if (isError(loaded)) return loaded;
  const slot = planned.passId || planned.scheduledFor ? null : slotWrittenFor(loaded, planned, at);
  const named = slot ? { ...planned, passId: slot.passId, scheduledFor: slot.time } : planned;
  const noSlot = loaded.slotless.has(planned.medicationId);
  return doseWarnings(loaded.due, named, ctx.now)
    .filter((w) => !(noSlot && w.type === "alreadyGiven"))
    .map((w) => doseWarningText(w, timeZone));
};

/**
 * A round's warnings at `at` as Today's Given all words them: each one after
 * its medication's title ("Ibuprofen 200 mg: …", `titledWarning`; alone for a
 * medication not found), one per medication, so the same text for two
 * medications stays two warnings.
 */
export const roundWarningTexts = (
  round: {
    medications: readonly { medication: { id: string; name: string; strength?: string | null } }[];
    warnings: AsNeededRound["warnings"];
  },
  at: Date,
  timeZone: string,
): string[] => {
  const titleOf = (medicationId: string) => {
    const item = round.medications.find((a) => a.medication.id === medicationId);
    return item ? medicationTitle(item.medication) : "";
  };
  return round.warnings(at).map((w) => titledWarning(titleOf(w.medicationId), doseWarningText(w, timeZone)));
};

/**
 * The Dose sheet's warnings on giving an as-needed Med time's round at `at`,
 * in its words: any of its medications over the day's maximum or within its
 * least gap (`asNeededRounds`' `warnings`), each naming its medication
 * (`roundWarningTexts`). None for a
 * clock or every-few-hours Med time, or a time before yesterday in the
 * recipient's zone (the days the due doses cover); read before the round is
 * saved.
 */
export const asNeededRoundNotices = async (
  ctx: ToolContext,
  timeZone: string,
  passId: string,
  at: Date,
): Promise<string[] | AppError> => {
  if (dayInZone(at, timeZone) < addDays(dayInZone(ctx.now, timeZone), -1)) return [];
  const pass = await medicationPassService.getById(asMember(ctx), passId);
  if (isError(pass)) return pass;
  if (pass?.timing?.type !== "asNeeded") return [];
  const loaded = await loadDue(ctx, timeZone);
  if (isError(loaded)) return loaded;
  const [round] = asNeededRounds(loaded.due, [pass]);
  if (!round) return [];
  return roundWarningTexts(round, at, timeZone);
};
