import type { AppError, MedicationSchedule, MedicationScheduleInput } from "@caretook/data";

import {
  INTERVAL_ANCHORS,
  intervalPassMixIssue,
  isError,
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
// minutes, unknown as it is, and the schema's issues under the tool's own
// field names. The Med time tools convert their timing through the same
// helpers.

/** What the tools tell an assistant about an unknown schedule. */
export const UNKNOWN_SCHEDULE_TEXT =
  "unknown when the source doesn't say when it's taken: never guess times. No dose of it is ever due or listed as not recorded.";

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
        .describe("At most this many in any 24 hours, when the prescriber set a limit."),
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
    z.object({ type: z.literal("unknown") }),
  ])
  .describe(
    `Required. { "type": "asNeeded", "maxPerDay"?, "minHoursBetween"? }, { "type": "scheduled", "slots": [...] }, { "type": "interval", "everyHours", "from", "nextDoseAt"?, "amount"? } (every few hours) or { "type": "unknown" }: ${UNKNOWN_SCHEDULE_TEXT}`,
  );

/** Every few hours or as needed in a tool's own fields (the Med time tools' timing too). */
type Rhythm =
  | {
      type: "interval";
      everyHours: number;
      from: (typeof INTERVAL_ANCHORS)[number];
      startsAt?: string | undefined;
    }
  | { type: "asNeeded"; maxPerDay?: number | undefined; minHoursBetween?: number | undefined };

/**
 * Every few hours or as needed, as a tool takes it (hours, an optional first
 * dose), in the stored minutes with the first dose now by default. Mapped
 * field by field: the stored schemas are strict.
 */
export const storedRhythm = (now: Date, rhythm: Rhythm) =>
  rhythm.type === "interval"
    ? {
        type: "interval" as const,
        everyMinutes: rhythm.everyHours * 60,
        from: rhythm.from,
        startsAt: rhythm.startsAt ?? now.toISOString(),
      }
    : {
        type: "asNeeded" as const,
        ...(rhythm.maxPerDay !== undefined ? { maxPerDay: rhythm.maxPerDay } : {}),
        ...(rhythm.minHoursBetween !== undefined ? { minMinutes: rhythm.minHoursBetween * 60 } : {}),
      };

/**
 * `value` checked by a shared schema: its output, or a `connectorTool:invalid`
 * error with each issue under `prefix` and the tool's own field names, the
 * first dose's named `startsAt`.
 */
export const checkedRhythm = <T>(
  schema: z.ZodType<T, unknown>,
  value: unknown,
  prefix: string,
  startsAt: string,
): T | ReturnType<typeof newError> => {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  const paths: Record<string, string> = {
    everyMinutes: "everyHours",
    startsAt,
    minMinutes: "minHoursBetween",
  };
  const issues = parsed.error.issues.map((issue) => {
    const field = String(issue.path[0] ?? "");
    return { path: `${prefix}.${paths[field] ?? field}`, message: issue.message };
  });
  return newError({ code: "connectorTool:invalid", meta: { issues } });
};

/** The shared schema's limits and wording, under the tool's own field names. */
const scheduleIssues = (schedule: MedicationScheduleInput) => {
  const checked = checkedRhythm(medicationScheduleZSchema, schedule, "schedule", "nextDoseAt");
  return isError(checked) ? checked : null;
};

/** The med time names a schedule's error didn't find in the group: for our own code, never in an answer. */
export const missingMedTimesOf = (error: AppError) =>
  (error.meta as { missingMedTimes?: string[] } | undefined)?.missingMedTimes ?? [];

/**
 * A tool's input with each of the `missing` med times as a time of its own (one
 * per name, none the schedule already has), to find what else is wrong with it.
 */
export const withStandInTimes = <T extends { schedule: z.output<typeof scheduleInput> }>(
  input: T,
  missing: readonly string[],
): T => {
  const { schedule } = input;
  if (schedule.type !== "scheduled") return input;
  const keys = [...new Set(missing.map(passNameKey))];
  const taken = new Set(schedule.slots.map((s) => s.time));
  const free = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`).filter(
    (t) => !taken.has(t),
  );
  const slots = schedule.slots.map((slot) => {
    const n = slot.medTime === undefined ? -1 : keys.indexOf(passNameKey(slot.medTime));
    return n === -1 ? slot : { ...slot, medTime: undefined, time: free[n] };
  });
  return { ...input, schedule: { ...schedule, slots } };
};

type Passes = Parameters<typeof sortPasses>[0];

/**
 * The tool's schedule as the stored one, the group's Med times (`passes`)
 * named by `passNameKey`, or a `connectorTool:invalid` error at the tool's
 * paths (`missingMedTimesOf` tells which names it didn't find).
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
    if (issues.length) {
      const missingMedTimes = schedule.slots.flatMap(({ medTime }) =>
        medTime !== undefined && !named(medTime) ? [medTime] : [],
      );
      return newError({ code: "connectorTool:invalid", meta: { issues, missingMedTimes } });
    }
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
      ...storedRhythm(ctx.now, { type: "interval", everyHours, from, startsAt: nextDoseAt }),
      ...(amount ? { amount } : {}),
    };
    return scheduleIssues(interval) ?? interval;
  }
  if (schedule.type === "unknown") return schedule;
  const asNeeded: MedicationScheduleInput = storedRhythm(ctx.now, schedule);
  return scheduleIssues(asNeeded) ?? asNeeded;
};
