import type { CarePeriodType } from "@caretook/data/schema";
import type { LucideIcon } from "lucide-react";

import { isCarePeriodType } from "@caretook/data/schema";
import {
  Ambulance,
  Armchair,
  Brain,
  Building2,
  HandHeart,
  Hospital,
  House,
  HousePlus,
  MapPin,
  Activity,
} from "lucide-react";
import { periodType, periodTypeNow, periodTypeShort } from "@caretook/data/labels/carePeriods";
import { localeFor } from "../i18n/locale";
import { activeLanguage } from "../i18n/text";

// Care periods in words: the one home for how a period, the current-period
// line, a timeline marker and a length read. Pure (no React or database);
// web:unit tests it. Times and days are in the recipient's zone, in `language`.

type TypeMeta = {
  /** The form's choice: "Rehab or skilled nursing". */
  label: string;
  /** Short, for markers and lists: "Rehab". */
  short: string;
  /** Where the recipient is: "In rehab". */
  now: string;
  icon: LucideIcon;
};

export const PERIOD_TYPE_META: Record<CarePeriodType, TypeMeta> = {
  home: { label: periodType.home, short: periodTypeShort.home, now: periodTypeNow.home, icon: House },
  emergency: {
    label: periodType.emergency,
    short: periodTypeShort.emergency,
    now: periodTypeNow.emergency,
    icon: Ambulance,
  },
  hospital: {
    label: periodType.hospital,
    short: periodTypeShort.hospital,
    now: periodTypeNow.hospital,
    icon: Hospital,
  },
  rehab: { label: periodType.rehab, short: periodTypeShort.rehab, now: periodTypeNow.rehab, icon: Activity },
  assistedLiving: {
    label: periodType.assistedLiving,
    short: periodTypeShort.assistedLiving,
    now: periodTypeNow.assistedLiving,
    icon: Building2,
  },
  memoryCare: {
    label: periodType.memoryCare,
    short: periodTypeShort.memoryCare,
    now: periodTypeNow.memoryCare,
    icon: Brain,
  },
  nursingHome: {
    label: periodType.nursingHome,
    short: periodTypeShort.nursingHome,
    now: periodTypeNow.nursingHome,
    icon: Armchair,
  },
  hospiceHome: {
    label: periodType.hospiceHome,
    short: periodTypeShort.hospiceHome,
    now: periodTypeNow.hospiceHome,
    icon: HousePlus,
  },
  hospiceFacility: {
    label: periodType.hospiceFacility,
    short: periodTypeShort.hospiceFacility,
    now: periodTypeNow.hospiceFacility,
    icon: HandHeart,
  },
  other: { label: periodType.other, short: periodTypeShort.other, now: periodTypeNow.other, icon: MapPin },
};

/** A type's wording and icon; a type this build doesn't know reads as Other. */
export const periodTypeMeta = (type: string) => PERIOD_TYPE_META[isCarePeriodType(type) ? type : "other"];

/** What the wording needs from a period. */
export type PeriodWords = { type: string; label: string | null };

/**
 * A period's name: its short type, or for Other its label ("Daughter's
 * house"). The label otherwise goes beside it (`periodTitle`).
 */
export const periodName = ({ type, label }: PeriodWords) =>
  periodTypeMeta(type) === PERIOD_TYPE_META.other && label ? label : periodTypeMeta(type).short;

/** A period's heading: "Hospital · Cardiac unit", or Other's label alone. */
export const periodTitle = (period: PeriodWords) => {
  const name = periodName(period);
  return period.label && period.label !== name ? `${name} · ${period.label}` : name;
};

/** Where the recipient is now: "In hospital", or Other's label. */
export const nowText = (period: PeriodWords) =>
  periodTypeMeta(period.type) === PERIOD_TYPE_META.other && period.label
    ? period.label
    : periodTypeMeta(period.type).now;

export const dayText = (day: number) => `day ${day}`;

/**
 * The current-period line: "In hospital · Mercy General · day 4". The place's
 * name when there is one, else the label (Other's label is already its name).
 * A null `day` leaves the number out.
 */
export const currentLineText = (
  period: PeriodWords,
  { placeName, day }: { placeName?: string | null; day: number | null },
) => {
  const isOther = periodTypeMeta(period.type) === PERIOD_TYPE_META.other;
  const where = placeName || (isOther ? null : period.label);
  return [nowText(period), where, day === null ? null : dayText(day)].filter(Boolean).join(" · ");
};

// ---------------------------------------------------------------------------
// Times and days, in the recipient's zone
// ---------------------------------------------------------------------------

const formats = new Map<string, Intl.DateTimeFormat>();
const format = (locale: string, name: string, options: Intl.DateTimeFormatOptions) => {
  const key = `${locale}:${name}`;
  let f = formats.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, options);
    formats.set(key, f);
  }
  return f;
};

/** "14:20" in the zone. */
export const timeText = (iso: string, timeZone: string, language = activeLanguage()) =>
  format(localeFor(language), `t:${timeZone}`, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));

/** A machine format (en-US only to compare): the year an instant falls in. */
const yearOf = (instant: string | number | Date, timeZone: string) =>
  format("en-US", `y:${timeZone}`, { timeZone, year: "numeric" }).format(new Date(instant));

/** "Nov 12", with the year when it isn't `now`'s ("Nov 12, 2025"). */
export const dateText = (iso: string, timeZone: string, now: Date, language = activeLanguage()) => {
  const withYear = yearOf(iso, timeZone) !== yearOf(now, timeZone);
  return format(localeFor(language), `d:${timeZone}:${withYear}`, {
    timeZone,
    month: "short",
    day: "numeric",
    year: withYear ? "numeric" : undefined,
  }).format(new Date(iso));
};

/** A start: "Nov 12, 14:20", or "Nov 12" for a date-only start. */
export const startText = (
  startedAt: string,
  dateOnly: boolean,
  timeZone: string,
  now: Date,
  language = activeLanguage(),
) =>
  dateOnly
    ? dateText(startedAt, timeZone, now, language)
    : `${dateText(startedAt, timeZone, now, language)}, ${timeText(startedAt, timeZone, language)}`;

/** Where a span ends on the periods page: "until Nov 20" (a date, like the next start shows it), or "now". */
export const untilText = (endsAt: string | null, timeZone: string, now: Date, language = activeLanguage()) =>
  endsAt ? `until ${dateText(endsAt, timeZone, now, language)}` : "now";

/** A length in calendar days: "Less than a day", "1 day", "9 days", "3 weeks", "4 months". */
export const lengthText = (days: number) => {
  if (days < 1) return "Less than a day";
  if (days === 1) return "1 day";
  if (days < 14) return `${days} days`;
  if (days < 60) return `${Math.floor(days / 7)} weeks`;
  const months = Math.floor(days / 30);
  return months < 24 ? `${months} months` : `${Math.floor(days / 365)} years`;
};

// ---------------------------------------------------------------------------
// Timeline markers
// ---------------------------------------------------------------------------

export type MarkerWords = {
  /** The period before (null for the first period). */
  from: PeriodWords | null;
  to: PeriodWords & { dateOnly: boolean; startedAt: string };
  placeName?: string | null;
  placeDetail?: string | null;
};

/** "Mercy General, room 412": the place and its detail (the detail as written, after the first comma). */
const placeText = ({ placeName, placeDetail, to }: MarkerWords) => {
  const name = placeName || (periodTypeMeta(to.type) === PERIOD_TYPE_META.other ? null : to.label);
  const detail = placeDetail ? placeDetail.charAt(0).toLowerCase() + placeDetail.slice(1) : null;
  return [name, detail].filter(Boolean).join(", ") || null;
};

/** A marker row: "Home → Hospital · Mercy General, room 412 · 14:20", or "Started: Home" for the first. A date-only start has no time. */
export const markerText = (marker: MarkerWords, timeZone: string, language = activeLanguage()) => {
  const head = marker.from
    ? `${periodName(marker.from)} → ${periodName(marker.to)}`
    : `Started: ${periodName(marker.to)}`;
  const time = marker.to.dateOnly ? null : timeText(marker.to.startedAt, timeZone, language);
  return [head, placeText(marker), time].filter(Boolean).join(" · ");
};

/** The marker as one sentence for screen readers: "Moved from Home to Hospital, Mercy General, at 14:20". */
export const markerSentence = (marker: MarkerWords, timeZone: string, language = activeLanguage()) => {
  const place = placeText(marker);
  const where = place ? `, ${place}` : "";
  const when = marker.to.dateOnly
    ? ""
    : `${place ? "," : ""} at ${timeText(marker.to.startedAt, timeZone, language)}`;
  return marker.from
    ? `Moved from ${periodName(marker.from)} to ${periodName(marker.to)}${where}${when}`
    : `Started: ${periodName(marker.to)}${where}${when}`;
};

// ---------------------------------------------------------------------------
// Suggestions from events
// ---------------------------------------------------------------------------

/** The entry page's offer: "Start a hospital period?", "Start an emergency room period?". */
export const suggestionText = (type: string) => {
  const name = periodTypeMeta(type).short.toLowerCase();
  return `Start ${/^[aeiou]/.test(name) ? "an" : "a"} ${name} period?`;
};
