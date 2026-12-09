import type { MedicationSchedule, MedicationScheduleInput } from "@caretook/data";

import {
  INTERVAL_ANCHORS,
  intervalPassMixIssue,
  MEDICATION_LIMITS,
  MEDICATION_PASS_LIMITS,
  medicationScheduleZSchema,
  newError,
  passNameKey,
  scheduleTimeZSchema,
  sortPasses,
} from "@caretook/data";
import { z } from "zod";
import type { ToolContext } from "../registry";

// The schedule a tool takes (add_medication, update_medication) and its
// conversion to the stored one: Med times by name, a timed Med time only as
// the schedule's one slot, every few hours and as needed mapped to the stored
// minutes, and the schema's issues under the tool's own field names.

const text = (max: number, what: string) => z.string().trim().max(max).optional().describe(what);

export const slotInput = z
  .object({
    medTime: z
      .string()
      .trim()
      .min(1)
      .max(MEDICATION_PASS_LIMITS.name)
      .optional()
      .describe(
        'One of the care group\'s med times by name, as todays_doses and dose_schedule name them ("Morning"). A med time may be at a clock time, every few hours or as needed; one every few hours or as needed must be the only slot.',
      ),
    time: scheduleTimeZSchema
      .optional()
      .describe('A time of its own, 24-hour "HH:MM" in the care recipient\'s time zone ("14:00").'),
    amount: text(
      MEDICATION_LIMITS.doseAmount,
      'How much at this time, when it differs from the usual dose ("2 tablets").',
    ),
  })
  .superRefine((slot, ctx) => {
    if ((slot.medTime === undefined) === (slot.time === undefined))
      ctx.addIssue({ code: "custom", message: "Give either medTime or time, not both" });
  });

export const scheduleInput = z
  .discriminatedUnion("type", [
    z.object({
      type: z.literal("asNeeded"),
      maxPerDay: z
        .int()
        .min(1)
        .max(MEDICATION_LIMITS.maxPerDay)
        .optional()
        .describe("At most this many a day, when the prescriber set a limit."),
      minHoursBetween: z
        .number()
        .optional()
        .describe(
          "The least hours between doses, when the label sets one: a whole number from 1 to 24 (at least 4 hours apart is 4).",
        ),
    }),
    z.object({
      type: z.literal("interval"),
      everyHours: z
        .number()
        .describe("Hours between doses: a whole number from 1 to 24 (every 4 hours is 4)."),
      from: z
        .enum(INTERVAL_ANCHORS)
        .describe(
          "What the next dose is counted from: due (the last due time, so the times stay fixed: 8:00, 12:00, 16:00 …) or given (when the last dose was given, so a late dose moves the next one).",
        ),
      nextDoseAt: z.iso
        .datetime({ offset: true })
        .optional()
        .describe(
          'When the next dose is due, ISO 8601 with the care recipient\'s offset ("2026-11-29T14:00:00-08:00"). Default: now.',
        ),
      amount: text(
        MEDICATION_LIMITS.doseAmount,
        'How much each time, when it differs from the usual dose ("2 tablets").',
      ),
    }),
    z.object({
      type: z.literal("scheduled"),
      slots: z
        .array(slotInput)
        .min(1)
        .max(MEDICATION_LIMITS.scheduleTimes)
        .describe(
          `When it's given each day: 1 to ${MEDICATION_LIMITS.scheduleTimes} slots, each a med time or a time of its own.`,
        ),
    }),
  ])
  .describe(
    'Required. { "type": "asNeeded", "maxPerDay"?, "minHoursBetween"? }, { "type": "scheduled", "slots": [...] } or { "type": "interval", "everyHours", "from", "nextDoseAt"?, "amount"? } (every few hours).',
  );

/** The tool's names for the stored schedule's fields, in its issues. */
export const SCHEDULE_PATHS: Record<string, string> = {
  everyMinutes: "everyHours",
  startsAt: "nextDoseAt",
  minMinutes: "minHoursBetween",
};

/** The shared schema's limits and wording, under the tool's own field names. */
export const scheduleIssues = (schedule: MedicationScheduleInput) => {
  const parsed = medicationScheduleZSchema.safeParse(schedule);
  if (parsed.success) return null;
  const issues = parsed.error.issues.map((issue) => {
    const field = String(issue.path[0] ?? "");
    return { path: `schedule.${SCHEDULE_PATHS[field] ?? field}`, message: issue.message };
  });
  return newError({ code: "connectorTool:invalid", meta: { issues } });
};

type Passes = Parameters<typeof sortPasses>[0];

/**
 * The tool's schedule as the stored one, the group's Med times (`passes`)
 * named by `passNameKey`, or a `connectorTool:invalid` error at the tool's
 * paths.
 */
export const toStoredSchedule = (
  ctx: Pick<ToolContext, "now">,
  schedule: z.output<typeof scheduleInput>,
  passes: Passes,
): MedicationScheduleInput | ReturnType<typeof newError> => {
  if (schedule.type === "scheduled") {
    const known = sortPasses(passes);
    const named = (name: string) => known.find((p) => passNameKey(p.name) === passNameKey(name));
    const listed = known.length
      ? `Med times: ${known.map((p) => `${p.name} (${p.time})`).join(", ")}.`
      : "This care group has no med times.";
    const issues = schedule.slots.flatMap((slot, n) =>
      slot.medTime !== undefined && !named(slot.medTime)
        ? [{ path: `schedule.slots.${n}.medTime`, message: `No med time called ${slot.medTime}. ${listed}` }]
        : [],
    );
    if (issues.length) return newError({ code: "connectorTool:invalid", meta: { issues } });
    const scheduled: MedicationSchedule = {
      type: "scheduled",
      slots: schedule.slots.map((slot) => {
        const at = slot.medTime !== undefined ? { passId: named(slot.medTime)!.id } : { time: slot.time! };
        return slot.amount ? { ...at, amount: slot.amount } : at;
      }),
    };
    // One rhythm per medication: a timed med time is its only slot.
    const mix = intervalPassMixIssue(scheduled, passes);
    if (mix)
      return newError({
        code: "connectorTool:invalid",
        meta: { issues: [{ path: "schedule.slots", message: mix.message }] },
      });
    return scheduled;
  }
  if (schedule.type === "interval") {
    const { everyHours, from, nextDoseAt, amount } = schedule;
    const interval: MedicationScheduleInput = {
      type: "interval",
      everyMinutes: everyHours * 60,
      from,
      startsAt: nextDoseAt ?? ctx.now.toISOString(),
      ...(amount ? { amount } : {}),
    };
    return scheduleIssues(interval) ?? interval;
  }
  // Mapped field by field: the stored schema is strict.
  const { maxPerDay, minHoursBetween } = schedule;
  const asNeeded: MedicationScheduleInput = {
    type: "asNeeded",
    ...(maxPerDay !== undefined ? { maxPerDay } : {}),
    ...(minHoursBetween !== undefined ? { minMinutes: minHoursBetween * 60 } : {}),
  };
  return scheduleIssues(asNeeded) ?? asNeeded;
};
