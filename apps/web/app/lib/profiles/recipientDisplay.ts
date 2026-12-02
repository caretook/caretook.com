import type { CodeStatus } from "@caretook/data/schema";

import { dayInZone } from "@caretook/data/domain";
import { labelWords, profile, type Words } from "@caretook/data/i18n";
import { localeFor } from "../i18n/locale";
import { activeLanguage } from "../i18n/text";
import { activeWords } from "../i18n/useWords";
import { codeStatus } from "@caretook/data/labels/profiles";

// How a care recipient's profile reads (profiles): the age, the birthday, the
// labels for the medical basics, and the daily routine's lines. Pure, so web:unit tests it; the profile
// page, its sheets and the timeline's recipient card all use it.

/** What a viewer sees in place of the writers' details. English: a screen says `profile`'s `viewerDetails`. */
export const VIEWER_DETAILS_LINE = profile.text.viewerDetails;

/**
 * What an edit control says without a connection (profile writes are online
 * only). English: a screen says `profile`'s `needsConnection`.
 */
export const PROFILE_NEEDS_CONNECTION = profile.text.needsConnection;

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Whole years from a "YYYY-MM-DD" birthday to a "YYYY-MM-DD" day, or null for
 * a birthday that isn't a date or is after the day. A Feb 29 birthday turns
 * a year older on Mar 1 in years without one.
 */
export const ageOn = (dateOfBirth: string, day: string): number | null => {
  const born = DATE.exec(dateOfBirth);
  const today = DATE.exec(day);
  if (!born || !today) return null;
  const [by, bm, bd] = born.slice(1).map(Number) as [number, number, number];
  const [ty, tm, td] = today.slice(1).map(Number) as [number, number, number];
  const check = new Date(Date.UTC(by, bm - 1, bd));
  if (check.getUTCMonth() !== bm - 1 || check.getUTCDate() !== bd) return null;
  const age = ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
  return age < 0 ? null : age;
};

/**
 * "Age 87", counted on the recipient's own day (their time zone), so it turns
 * over on their birthday wherever the reader is. Null without a birthday, or
 * for one in the future.
 */
export const ageText = (
  dateOfBirth: string | null | undefined,
  timeZone: string | null | undefined,
  now: Date,
  words: Words = activeWords(),
): string | null => {
  if (!dateOfBirth) return null;
  let day: string;
  try {
    day = dayInZone(now, timeZone || "UTC");
  } catch {
    day = dayInZone(now, "UTC");
  }
  const age = ageOn(dateOfBirth, day);
  return age === null ? null : words.of(profile)("age", { count: age });
};

/** A stored birthday (`1941-03-09`) as a long date ("March 9, 1941") in `language`, whatever the device's zone. */
export const birthdayText = (value: string, locale?: string, language = activeLanguage()) => {
  const date = new Date(`${value}T00:00:00Z`);
  if (!DATE.test(value) || Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(locale ?? localeFor(language), { timeZone: "UTC", dateStyle: "long" });
};

export const CODE_STATUS_LABELS: Record<CodeStatus, string> = codeStatus;

const isCodeStatus = (value: string): value is CodeStatus => Object.hasOwn(codeStatus, value);

/** A code status for people; a value this build doesn't know shows as it is. */
export const codeStatusLabel = (value: string | null | undefined, words: Words = activeWords()) =>
  value ? (isCodeStatus(value) ? labelWords({ codeStatus }, value, words) : value) : null;

/** What a screen reader says for a blood type ("A positive"), since "A+" reads as "A plus". */
export const bloodTypeSpoken = (value: string, words: Words = activeWords()) => {
  const sign = value.endsWith("+") ? "positive" : value.endsWith("-") ? "negative" : null;
  return sign ? words.of(profile)(`bloodType.${sign}`, { type: value.slice(0, -1) }) : value;
};

/** A blood type as written ("O−", with a real minus sign). */
export const bloodTypeLabel = (value: string | null | undefined) =>
  value ? (value.endsWith("-") ? `${value.slice(0, -1)}−` : value) : null;

export type BasicsInput = {
  codeStatus: string | null;
  bloodType: string | null;
  primaryLanguage: string | null;
  pronouns: string | null;
};

export type BasicLine = {
  id: "codeStatus" | "bloodType" | "primaryLanguage" | "pronouns";
  label: string;
  value: string;
  /** What a screen reader says, when it differs from `value`. */
  spoken?: string;
};

/** The Basics card's lines, in order, each only when set. */
export const basicLines = (recipient: BasicsInput, words: Words = activeWords()): BasicLine[] => {
  const t = words.of(profile);
  const lines: BasicLine[] = [];
  const code = codeStatusLabel(recipient.codeStatus, words);
  if (code) lines.push({ id: "codeStatus", label: t("basics.codeStatus"), value: code });
  const blood = bloodTypeLabel(recipient.bloodType);
  if (blood && recipient.bloodType)
    lines.push({
      id: "bloodType",
      label: t("basics.bloodType"),
      value: blood,
      spoken: bloodTypeSpoken(recipient.bloodType, words),
    });
  const language = recipient.primaryLanguage?.trim();
  if (language) lines.push({ id: "primaryLanguage", label: t("basics.primaryLanguage"), value: language });
  const pronouns = recipient.pronouns?.trim();
  if (pronouns) lines.push({ id: "pronouns", label: t("basics.pronouns"), value: pronouns });
  return lines;
};

/** The daily routine's fields, in the order every screen shows them. */
export const ROUTINE_FIELD_IDS = [
  "routineMeals",
  "routineMobility",
  "routineSleep",
  "likes",
  "dislikes",
] as const;
export type RoutineFieldId = (typeof ROUTINE_FIELD_IDS)[number];

export type RoutineInput = Partial<Record<RoutineFieldId, string | null>>;

export type RoutineLine = { id: RoutineFieldId; label: string; value: string };

/** The daily routine's fields with their labels, in order: what the form asks. */
export const routineFields = (words: Words = activeWords()): { id: RoutineFieldId; label: string }[] => {
  const t = words.of(profile);
  return ROUTINE_FIELD_IDS.map((id) => ({ id, label: t(`routine.${id}`) }));
};

/** The fields' ids and labels in English, in order. A screen says `routineFields()`, in the reader's language. */
export const ROUTINE_FIELDS: readonly { id: RoutineFieldId; label: string }[] = ROUTINE_FIELD_IDS.map(
  (id) => ({
    id,
    label: profile.text.routine[id],
  }),
);

/** The daily routine's lines, in order, each only when filled in. */
export const routineLines = (recipient: RoutineInput, words: Words = activeWords()): RoutineLine[] =>
  routineFields(words).flatMap(({ id, label }) => {
    const value = recipient[id]?.trim();
    return value ? [{ id, label, value }] : [];
  });
