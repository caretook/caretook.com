import type { DoseSlot } from "@caretook/data/schema";

import {
  doseText,
  intervalText,
  dueDosesService,
  duePasses,
  isError,
  medicationTitle,
  slotStateText,
} from "@caretook/data";
import { z } from "zod";
import { defineTool, READ_ANNOTATIONS } from "../registry";
import { zonedIso } from "../time";
import { asMember, loadGroup, loadMembers } from "./shared";
import { doseIds } from "./textIds";

/** One slot as the assistant sees it, in the recipient's zone. */
const toSlot = (slot: DoseSlot, timeZone: string, who: Map<string, string | null>) => ({
  medicationId: slot.medication.id,
  medication: medicationTitle(slot.medication, { full: true }),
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
 * overdue, given, skipped, refused), yesterday's doses not recorded, and the
 * as-needed medications' counts over the last 24 hours.
 */
export const todaysDoses = defineTool({
  name: "todays_doses",
  title: "Today's doses",
  description:
    "Today's medication doses in the care recipient's day, as the app's Today shows them: each med time (such as Morning, with its id for give_pass) or medication's own time with its medications and their state (upcoming, due, overdue, given, skipped, refused), who logged the answered ones, yesterday's doses not recorded (missed: nobody recorded them, they may have been given), and as-needed medications with how many were given in the last 24 hours (countLast24Hours; hours, not the calendar day, so midnight resets nothing) against their maximum (maxPerDay), how many more that leaves now (left), their least hours between doses (minHoursBetween) and when the next dose is allowed (nextAllowedAt): the later of that gap's end and, once left is 0, the moment enough of those doses are 24 hours old; null when neither limit holds one back now. A medication every few hours (interval) is at its own times: today's doses so far and its next one, never the rest of the day laid out; counted from when given, the next is due an interval after the last answer, and an unanswered one stays overdue. For the days ahead, use dose_schedule.",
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

    const read = await dueDosesService.loadDueDoses(asMember(ctx), {
      groupId: ctx.groupId,
      timeZone,
      now: ctx.now,
    });
    if (isError(read)) return read;
    const { due, input } = read;
    const rounds = duePasses(due, input.passes).map((pass) => ({
      // The med time's id, what give_pass takes; null for a medication's own time.
      passId: pass.passId,
      // A time of its own is named by its medication, every ingredient said.
      name: pass.name ?? (pass.slots[0] ? medicationTitle(pass.slots[0].medication, { full: true }) : ""),
      time: pass.time,
      at: zonedIso(pass.at, timeZone),
      state: pass.state,
      slots: pass.slots.map((slot) => toSlot(slot, timeZone, who)),
    }));
    const missed = due.missed.map((slot) => toSlot(slot, timeZone, who));
    const asNeeded = due.asNeeded.map((a) => ({
      medicationId: a.medication.id,
      medication: medicationTitle(a.medication, { full: true }),
      countLast24Hours: a.count,
      maxPerDay: a.max,
      left: a.left,
      minHoursBetween: a.minMinutes ? a.minMinutes / 60 : null,
      // The later of the gap's end and room under the maximum, while it is ahead.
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
            `Not recorded yesterday: ${missed.map(missedLabel).join(", ")}.${doseIds(missed.map((s) => ({ ...s, label: missedLabel(s) })))}`,
          ]
        : []),
      ...(asNeeded.length
        ? [
            `As needed: ${asNeeded
              .map(
                (a) =>
                  `${a.medication} ${a.countLast24Hours}${a.maxPerDay ? ` of ${a.maxPerDay}` : ""} in the last 24 hours${a.nextAllowedAt ? `, next from ${a.nextAllowedAt}` : ""}`,
              )
              .join("; ")}.${doseIds(asNeeded.map((a) => ({ ...a, label: a.medication })))}`,
          ]
        : []),
    ].join("\n");
    return { text, structured: { day: due.day, timeZone, passes: rounds, missed, asNeeded } };
  },
});
