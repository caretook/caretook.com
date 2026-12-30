import type { AppError, DueDose, DueDosesInput } from "@caretook/data";
import type { ToolContext } from "../registry";

import {
  dueDoses,
  dueDosesService,
  isError,
  medicationPassService,
  scheduleWithPasses,
} from "@caretook/data";
import {
  asNeededRounds,
  asNeededWarnings,
  doseWarnings,
  doseWarningText,
  intervalSlotFor,
  isIntervalPassSlot,
  lastNightSlotFor,
  medicationTitle,
  type AsNeededRound,
  type DoseSlot,
  type DueDoses,
  type PlannedDose,
} from "@caretook/data/schema";
import { addDays, dayInZone, titledWarning } from "@caretook/data/domain";
import { asMember } from "./shared";

/** The group's due doses now, with what they're read from. */
const loadDue = (ctx: ToolContext, timeZone: string) =>
  dueDosesService.loadDueDoses(asMember(ctx), { groupId: ctx.groupId, timeZone, now: ctx.now });

/**
 * The slot a dose of `dose.medicationId` at `at` is written against, as the
 * write finds it (`assistantActionService`'s `scheduledDose`): on an interval
 * schedule, an interval med time's too, the instance the dose answers
 * (`intervalSlotFor`, read from what's due at `at`); else the medication's
 * nearest clock slot within the window, answered or not, a round of an
 * interval med time aside, else last night's (`lastNightSlotFor`). Null for
 * none (as needed, or off schedule).
 */
const slotWrittenFor = (
  { due, input }: { due: DueDoses; input: DueDosesInput },
  dose: Pick<PlannedDose, "medicationId" | "status">,
  at: Date,
): DoseSlot | null => {
  const medication = input.medications.find((m) => m.id === dose.medicationId);
  const rule = medication && scheduleWithPasses(medication.schedule, input.passes ?? []);
  if (rule?.type === "interval") {
    const slotsWith = (doses: readonly DueDose[]) => {
      const then = dueDoses({ ...input, doses, now: at });
      return { ...then, matched: then.matched.filter((s) => s.medication.id === dose.medicationId) };
    };
    return intervalSlotFor(slotsWith, input.doses, rule, dose, at);
  }
  const off = (s: DoseSlot) => Math.abs(new Date(s.at).getTime() - at.getTime());
  const near = due.matched
    .filter(
      (s) =>
        s.medication.id === dose.medicationId &&
        s.medication.schedule.type !== "interval" &&
        !isIntervalPassSlot(s) &&
        off(s) <= due.windowMinutes * 60_000,
    )
    .reduce<DoseSlot | null>((best, s) => (!best || off(s) < off(best) ? s : best), null);
  return near ?? lastNightSlotFor(due, dose.medicationId, at);
};

/**
 * The Dose sheet's warnings on a dose about to be logged, in its words: its
 * slot already given, an as-needed one at its maximum over 24 hours, a least gap not yet
 * passed. Only a given dose is checked, one from before yesterday in the
 * recipient's zone (whose slots the due doses don't cover) only against the
 * as-needed limits (`asNeededWarnings`); read before the dose is saved. A
 * dose that names no slot is checked as the slot it will be written against,
 * so one between a given slot and an open one warns when it's recorded
 * against the given one. A medication itself as needed or unknown now is
 * written with no slot, so none of its slots was "already given", on a day
 * before that change too (`DueDoses.slotless`); one whose Med time is as
 * needed now still has its clock slots on the days before.
 */
export const doseWarningNotices = async (
  ctx: ToolContext,
  timeZone: string,
  planned: PlannedDose,
): Promise<string[] | AppError> => {
  if (planned.status !== "given") return [];
  const at = planned.occurredAt ? new Date(planned.occurredAt) : ctx.now;
  const loaded = await loadDue(ctx, timeZone);
  if (isError(loaded)) return loaded;
  if (dayInZone(at, timeZone) < addDays(dayInZone(ctx.now, timeZone), -1))
    return asNeededWarnings(loaded.due, planned, ctx.now).map((w) => doseWarningText(w, timeZone));
  const slot = planned.passId || planned.scheduledFor ? null : slotWrittenFor(loaded, planned, at);
  const named = slot ? { ...planned, passId: slot.passId, scheduledFor: slot.time } : planned;
  return doseWarnings(loaded.due, named, ctx.now).map((w) => doseWarningText(w, timeZone));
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
    return item ? medicationTitle(item.medication, { full: true }) : "";
  };
  return round.warnings(at).map((w) => titledWarning(titleOf(w.medicationId), doseWarningText(w, timeZone)));
};

/**
 * The Dose sheet's warnings on giving an as-needed Med time's round at `at`,
 * in its words: any of its medications over its maximum in 24 hours or within its
 * least gap (`asNeededRounds`' `warnings`), each naming its medication
 * (`roundWarningTexts`). None for a
 * clock or every-few-hours Med time; read before the round is saved.
 */
export const asNeededRoundNotices = async (
  ctx: ToolContext,
  timeZone: string,
  passId: string,
  at: Date,
): Promise<string[] | AppError> => {
  const pass = await medicationPassService.getById(asMember(ctx), passId);
  if (isError(pass)) return pass;
  if (pass?.timing?.type !== "asNeeded") return [];
  const loaded = await loadDue(ctx, timeZone);
  if (isError(loaded)) return loaded;
  const [round] = asNeededRounds(loaded.due, [pass]);
  if (!round) return [];
  return roundWarningTexts(round, at, timeZone);
};
