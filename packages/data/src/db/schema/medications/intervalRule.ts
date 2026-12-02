import { z } from "zod";

// A dose every few hours: every `everyMinutes` of elapsed time, counted from
// the last due time (`due`) or from when the last dose was answered
// (`given`), starting at the first dose's moment. One rule for anything given
// on an interval. Client-safe; data:unit tests it.

/** What the next dose is counted from: the last due time, or when the last one was answered. */
export const INTERVAL_ANCHORS = ["due", "given"] as const;
export type IntervalAnchor = (typeof INTERVAL_ANCHORS)[number];

export type IntervalRule = {
  /** The interval in minutes: whole hours, 1 to 24 (`INTERVAL_LIMITS`). */
  everyMinutes: number;
  from: IntervalAnchor;
  /** The first dose's moment (ISO 8601). */
  startsAt: string;
};

export const INTERVAL_LIMITS = { minMinutes: 60, maxMinutes: 1440, stepMinutes: 60 } as const;

/** How far a dose reaches for its due time, in minutes (default for clock slots). */
const WINDOW_MAX_MINUTES = 120;

export const intervalRuleZSchema = z.strictObject({
  everyMinutes: z
    .number({ error: "Enter how many hours" })
    .int({ error: "Use whole hours" })
    .min(INTERVAL_LIMITS.minMinutes, { error: "At least every hour" })
    .max(INTERVAL_LIMITS.maxMinutes, { error: "At most every 24 hours" })
    .multipleOf(INTERVAL_LIMITS.stepMinutes, { error: "Use whole hours" }),
  from: z.enum(INTERVAL_ANCHORS, { error: "Choose from due or from given" }),
  startsAt: z.iso
    .datetime({ offset: true, error: "Enter when the next dose is" })
    .transform((v) => new Date(v).toISOString()),
}) satisfies z.ZodType<IntervalRule, unknown>;

export type IntervalRuleInput = z.input<typeof intervalRuleZSchema>;

/**
 * An as-needed medication's least gap between doses, in minutes: the
 * interval's limits, worded as a gap ("At least 1 hour", not "every hour").
 */
export const asNeededGapZSchema = z
  .number({ error: "Enter how many hours" })
  .int({ error: "Use whole hours" })
  .min(INTERVAL_LIMITS.minMinutes, { error: "At least 1 hour" })
  .max(INTERVAL_LIMITS.maxMinutes, { error: "At most 24 hours" })
  .multipleOf(INTERVAL_LIMITS.stepMinutes, { error: "Use whole hours" });

/**
 * How far a dose reaches for an interval dose's due time, in minutes: the
 * smaller of 120 and half the interval, so it never reaches the neighbour.
 */
export const intervalWindowMinutes = (everyMinutes: number) =>
  Math.min(WINDOW_MAX_MINUTES, Math.floor(everyMinutes / 2));

/**
 * How long after an answer a dose answers the next one from given: the
 * interval less the window. A dose with no other this long before it surely
 * answered its chain (whatever came earlier), so a chain can be read on from
 * it (`dueDoses`' `lastAnswers`).
 */
export const intervalAnswerGapMinutes = (everyMinutes: number) =>
  everyMinutes - intervalWindowMinutes(everyMinutes);
