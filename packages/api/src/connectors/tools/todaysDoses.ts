import type { DueDose, DueMedication } from "@caretook/data";

import {
  doseText,
  intervalText,
  dueDoses,
  duePasses,
  isError,
  medicationPassService,
  medicationService,
  medicationTitle,
  normalizeSchedule,
  passTitle,
  scheduleWithPasses,
  slotStateText,
  timelineEntryService,
} from "@caretook/data";
import { z } from "zod";
import { defineTool, READ_ANNOTATIONS } from "../registry";
import { zonedIso } from "../time";
import { entriesBetween } from "./readSupport";
import { asMember, loadGroup, loadMembers } from "./shared";
import { doseIds } from "./textIds";
import { addDays, dayInZone, startOfDay } from "@caretook/data/domain";

/** One slot as the assistant sees it, in the recipient's zone. */
const toSlot = (
  slot: ReturnType<typeof dueDoses>["slots"][number],
  timeZone: string,
  who: Map<string, string | null>,
) => ({
  medicationId: slot.medication.id,
  medication: medicationTitle(slot.medication),
  // "every 4 hours, from when given" for a medication every few hours, else null.
  interval: slot.medication.schedule.type === "interval" ? intervalText(slot.medication.schedule) : null,
  amount: slot.amount,
  time: slot.time,
  at: zonedIso(slot.at, timeZone),
  state: slot.state,
  status: slotStateText(slot, timeZone),
  dose: slot.dose
    ? {
        entryId: slot.dose.id,
        status: slot.dose.details.status,
        loggedAt: zonedIso(slot.dose.occurredAt, timeZone),
        loggedBy: slot.dose.createdBy ? (who.get(slot.dose.createdBy) ?? null) : null,
      }
    : null,
});

/**
 * Today's medication rounds in the recipient's zone, from the same core the
 * app's Today uses: each pass with its slots and their state (upcoming, due,
 * overdue, given, skipped, refused), yesterday's missed doses, and the
 * as-needed medications' counts so far.
 */
export const todaysDoses = defineTool({
  name: "todays_doses",
  title: "Today's doses",
  description:
    "Today's medication doses in the care recipient's day, as the app's Today shows them: each med time (such as Morning, with its id for give_pass) or medication's own time with its medications and their state (upcoming, due, overdue, given, skipped, refused), who logged the answered ones, yesterday's missed doses, and as-needed medications with today's count against their maximum, their least hours between doses (minHoursBetween) and, while that gap since the latest given dose hasn't passed, when the next is allowed (nextAllowedAt; null once it has). A medication every few hours (interval) is at its own times: today's doses so far and its next one, never the rest of the day laid out; counted from when given, the next is due an interval after the last answer, and an unanswered one stays overdue. For the days ahead, use dose_schedule.",
  scope: "read",
  input: z.object({}),
  annotations: READ_ANNOTATIONS,
  handler: async (_input, ctx) => {
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    const { timeZone } = loaded;
    const members = await loadMembers(ctx);
    if (isError(members)) return members;
    const who = new Map(members.map((m) => [m.id, m.name]));

    const meds = await medicationService.list(asMember(ctx), { groupId: ctx.groupId });
    if (isError(meds)) return meds;
    const passes = await medicationPassService.list(asMember(ctx), {
      groupId: ctx.groupId,
      includeDeleted: true,
    });
    if (isError(passes)) return passes;

    // Doses since yesterday began in the recipient's zone: what the core reads.
    const from = startOfDay(addDays(dayInZone(ctx.now, timeZone), -1), timeZone).toISOString();
    const entries = await entriesBetween(ctx, { kinds: ["dose"], from });
    if (isError(entries)) return entries;
    // The schedule each day had, from the first day the matching reaches.
    const changesFrom = startOfDay(addDays(dayInZone(ctx.now, timeZone), -2), timeZone);
    const changes = await timelineEntryService.scheduleChanges(asMember(ctx), {
      groupId: ctx.groupId,
      from: changesFrom.toISOString(),
    });
    if (isError(changes)) return changes;

    // Read through their med times. Ones stopped since then too, as the device takes them
    // (`dueMedicationsQuery`): their doses answered an interval med time's rounds.
    const medications = meds.data.flatMap((m): DueMedication[] => {
      const schedule = normalizeSchedule(m.schedule);
      if (!schedule || (m.status !== "current" && new Date(m.updatedAt) < changesFrom)) return [];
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
      const occurredAt = new Date(e.occurredAt).toISOString();
      return [{ id: e.id, occurredAt, details, createdBy: e.createdBy }];
    });

    // Each interval medication's latest answer before then: a from-given one goes on from it.
    const lastAnswers = await timelineEntryService.lastAnswers(asMember(ctx), {
      groupId: ctx.groupId,
      medications,
      before: from,
    });
    if (isError(lastAnswers)) return lastAnswers;

    const due = dueDoses({
      medications,
      passes: passes.data,
      doses,
      lastAnswers,
      changes,
      now: ctx.now,
      timeZone,
    });
    const rounds = duePasses(due, passes.data).map((pass) => ({
      // The med time's id, what give_pass takes; null for a medication's own time.
      passId: pass.passId,
      name: passTitle(pass),
      time: pass.time,
      at: zonedIso(pass.at, timeZone),
      state: pass.state,
      slots: pass.slots.map((slot) => toSlot(slot, timeZone, who)),
    }));
    const missed = due.missed.map((slot) => toSlot(slot, timeZone, who));
    const asNeeded = due.asNeeded.map((a) => ({
      medicationId: a.medication.id,
      medication: medicationTitle(a.medication),
      countToday: a.count,
      maxPerDay: a.max,
      left: a.left,
      minHoursBetween: a.minMinutes ? a.minMinutes / 60 : null,
      // When the gap since the latest given dose ends, while it is ahead; else null.
      nextAllowedAt: a.nextAt ? zonedIso(a.nextAt, timeZone) : null,
    }));

    const roundLine = (r: (typeof rounds)[number]) =>
      [
        `${r.name ?? r.time} (${r.time}, ${r.state}${r.passId ? `, id ${r.passId}` : ""}):`,
        ...r.slots.map(
          (s) =>
            `  - ${s.medication}${s.amount ? `, ${s.amount}` : ""}${s.interval ? ` (${s.interval})` : ""}: ${s.dose ? `${doseText({ status: s.dose.status, amount: s.amount })} at ${s.dose.loggedAt}` : s.status}${doseIds([{ ...s, label: s.medication }])}`,
        ),
      ].join("\n");
    const missedLabel = (s: (typeof missed)[number]) => `${s.medication} at ${s.time}`;
    const text = [
      `Today, ${due.day} (${timeZone}):`,
      ...(rounds.length ? rounds.map(roundLine) : ["No scheduled doses today."]),
      ...(missed.length
        ? [
            `Missed yesterday: ${missed.map(missedLabel).join(", ")}.${doseIds(missed.map((s) => ({ ...s, label: missedLabel(s) })))}`,
          ]
        : []),
      ...(asNeeded.length
        ? [
            `As needed: ${asNeeded
              .map(
                (a) =>
                  `${a.medication} ${a.countToday}${a.maxPerDay ? ` of ${a.maxPerDay}` : ""} today${a.nextAllowedAt ? `, next from ${a.nextAllowedAt}` : ""}`,
              )
              .join("; ")}.${doseIds(asNeeded.map((a) => ({ ...a, label: a.medication })))}`,
          ]
        : []),
    ].join("\n");
    return { text, structured: { day: due.day, timeZone, passes: rounds, missed, asNeeded } };
  },
});
