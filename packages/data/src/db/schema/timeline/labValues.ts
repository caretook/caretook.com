import type { TimelineEntryDetails } from "./timelineEntry";

import { z } from "zod";
import { foldText } from "../../../domain/core/foldText";
import { LAB_TEXT_LIMITS } from "../../../domain/scan/labLimits";

// The values on a lab report (kind "labResults"), beside the entry's text: one
// entry is one report. Client-safe: the same definitions drive the form, the
// screens, the server and the connector.
//
// Everything is kept as the report prints it: no unit is converted, and no
// value is judged beyond the flag `labFlag` shows.

export const LAB_VALUE_LIMITS = {
  /** Results on one report. */
  results: 100,
  // Characters: name 120, text 200, unit 40, rangeText 100.
  ...LAB_TEXT_LIMITS,
} as const;

/** The flags a report prints beside a value. */
export const LAB_FLAGS = ["low", "high", "abnormal"] as const;
export type LabFlag = (typeof LAB_FLAGS)[number];

const words = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max, { error: `At most ${max} characters` });

/**
 * One test on the report: its value as a number or as words ("Negative",
 * "<5"), and, when the report prints them, the unit, the range (numbers, at
 * one end or both, or words) and the flag. An absent field is left out or null,
 * never an empty text.
 */
export const labResultZSchema = z
  .strictObject({
    name: z
      .string()
      .trim()
      .min(1, { error: "Enter a name" })
      .max(LAB_VALUE_LIMITS.name, { error: `At most ${LAB_VALUE_LIMITS.name} characters` }),
    value: z.number().nullish(),
    text: words(LAB_VALUE_LIMITS.text).nullish(),
    unit: words(LAB_VALUE_LIMITS.unit).nullish(),
    low: z.number().nullish(),
    high: z.number().nullish(),
    rangeText: words(LAB_VALUE_LIMITS.rangeText).nullish(),
    flag: z.enum(LAB_FLAGS).nullish(),
  })
  .superRefine((result, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    const { value, text, low, high, rangeText } = result;
    if (value == null && text == null) issue("value", "Enter a number or words");
    if (value != null && text != null) issue("text", "Enter a number or words, not both");
    if (low != null && high != null && low > high)
      issue("high", "The range's high number can't be below its low one");
    if (rangeText != null && (low != null || high != null))
      issue("rangeText", "Give the range as numbers or as words, not both");
  });
export type LabResult = z.infer<typeof labResultZSchema>;

/**
 * What makes two names one test: case and spaces only. "sodium" and " Sodium "
 * are one; "Glucose, urine" and "Glucose" are two.
 */
export const labTestKey = (name: string) => foldText(name);

// The rule is the list's own, so whatever takes the list (an assistant's
// action and its tool, through the details' shape) checks it too.
const labResultListZSchema = z
  .array(labResultZSchema)
  .min(1)
  .max(LAB_VALUE_LIMITS.results, { error: `At most ${LAB_VALUE_LIMITS.results} results` })
  .superRefine((results, ctx) => {
    const keys = new Set<string>();
    results.forEach(({ name }, i) => {
      const key = labTestKey(name);
      if (keys.has(key))
        ctx.addIssue({
          code: "custom",
          path: [i, "name"],
          message: "Each test can appear once per report",
        });
      keys.add(key);
    });
  });

/** A report's values: at least one (none is null details), each test once. */
export const labResultsDetailsZSchema = z.strictObject({ results: labResultListZSchema });
export type LabResultsDetails = z.infer<typeof labResultsDetailsZSchema>;

/** A lab results entry's values, told from every other kind's details. */
export const isLabResultsDetails = (d: TimelineEntryDetails | null | undefined): d is LabResultsDetails =>
  !!d && "results" in d;

/**
 * The flag to show: the one the report printed, else a number outside its
 * printed range (a bound is inside it). Words get only a printed one.
 */
export const labFlag = ({
  value,
  low,
  high,
  flag,
}: Pick<LabResult, "value" | "low" | "high" | "flag">): LabFlag | null => {
  if (flag) return flag;
  if (value == null) return null;
  if (low != null && value < low) return "low";
  if (high != null && value > high) return "high";
  return null;
};
