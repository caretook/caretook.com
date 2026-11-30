import type { Schedule } from "./entrySchedule";

import type { MonthlyBy, MonthWeek, RepeatFreq, RepeatRule, Weekday } from "@caretook/data/domain";
import {
  addDays,
  dayInZone,
  localDate,
  ordinal,
  parseRule,
  timeInZone,
  WEEKDAYS,
  weekdayName,
} from "@caretook/data/domain";
import { ENGLISH, findText, labelWords, type Words } from "@caretook/data/i18n";
import { repeatPreset, repeatUnit } from "@caretook/data/labels/appointments";
import { formatTime } from "../core/format";

// The repeat field's choices: what the sheet's controls
// hold, the rule they make, and a draft's timing as a series takes it. Pure;
// web:unit tests it. Expanding a rule (the preview) is rrule's, loaded with
// the field itself.

/** The field's first control: Doesn't repeat, Daily, Weekly, Monthly, or Custom (every N …). */
export const REPEAT_PRESETS = ["none", "daily", "weekly", "monthly", "custom"] as const;
export type RepeatPreset = (typeof REPEAT_PRESETS)[number];

export const PRESET_LABELS: Record<RepeatPreset, string> = repeatPreset;

/** Custom's unit, after "Every" and the number: "day", "days". */
export const unitText = (unit: RepeatFreq, count: number, words: Words = ENGLISH) =>
  labelWords({ repeatUnit }, { value: unit, count }, words);

/** The end's labels: an appointment's visits, or the times of anything else. */
export const endLabels = (kind: "visits" | "times", words: Words = ENGLISH) => {
  const t = words.of(findText);
  return kind === "visits"
    ? { after: t("repeat.afterVisits"), count: t("repeat.countVisits") }
    : { after: t("repeat.afterTimes"), count: t("repeat.countTimes") };
};

const DAY_PARTS = { weekday: "short", month: "short", day: "numeric" } as const;
const dayFormats = new Map<string, Intl.DateTimeFormat>();
/** A preview day, in a zone (the viewer's without one). */
const previewDay = (date: Date, words: Words, timeZone?: string) => {
  const key = `${words.locale ?? ""}|${timeZone ?? ""}`;
  let format = dayFormats.get(key);
  if (!format)
    dayFormats.set(key, (format = new Intl.DateTimeFormat(words.locale, { ...DAY_PARTS, timeZone })));
  return format.format(date);
};

/**
 * A preview line: an all-day visit's series day ("Wed, Nov 18"); a timed visit's
 * start instant, day and time both in the viewer's zone, as the Planner shows it
 * (a Wed 10 PM Los Angeles visit is "Thu, Nov 19, 1:00 AM" in New York).
 */
export const visitLabel = (visit: { day: string; start: string }, allDay: boolean, words: Words = ENGLISH) =>
  allDay
    ? previewDay(new Date(`${visit.day}T12:00:00Z`), words, "UTC")
    : words.of(findText)("repeat.visitAt", {
        day: previewDay(new Date(visit.start), words),
        time: formatTime(visit.start, words.language),
      });

export type RepeatEndChoice = "never" | "on" | "after";

export type RepeatChoice = {
  preset: RepeatPreset;
  /** Custom only: every `interval` `unit`s. The presets repeat every 1. */
  interval: number;
  unit: RepeatFreq;
  /** Weekly: the days. */
  weekdays: Weekday[];
  /** Monthly: on the start's date (the 18th), its weekday in the month (the 3rd Wednesday), or the last day. */
  monthlyBy: MonthlyBy["by"];
  /** A stored rule's ordinal and weekday (the last Friday), kept until the monthly choice changes. */
  keptWeekday?: { nth: MonthWeek; weekday: Weekday };
  end: RepeatEndChoice;
  /** "YYYY-MM-DD", for `end: "on"`. */
  until: string;
  /** For `end: "after"`. */
  count: number;
};

/** The weekday of a local day ("YYYY-MM-DD"). */
export const weekdayOf = (day: string): Weekday => {
  const [y, m, d] = day.split("-").map(Number);
  const js = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)).getUTCDay(); // 0 = Sunday
  return WEEKDAYS[(js + 6) % 7]!;
};

/** A day's week in its month: 1st to 4th, or the last (a 5th week counts as the last). */
export const monthWeekOf = (day: string): MonthWeek => {
  const date = Number(day.slice(8, 10));
  const nth = Math.ceil(date / 7);
  return nth >= 5 ? -1 : (nth as MonthWeek);
};

/** Whether a local day is the last of its month. */
export const isLastDayOfMonth = (day: string) => addDays(day, 1).slice(8, 10) === "01";

/**
 * The monthly labels for a first day: "On the 18th" ("On the 31st (skips
 * shorter months)" from the 29th on), "On the 3rd Wednesday" (or a stored
 * rule's kept ordinal and weekday).
 */
export const monthlyLabels = (
  startsOn: string,
  kept?: RepeatChoice["keptWeekday"],
  words: Words = ENGLISH,
) => {
  const t = words.of(findText);
  const week = kept?.nth ?? monthWeekOf(startsOn);
  const date = Number(startsOn.slice(8, 10));
  const day = words.language === "en" ? ordinal(date) : String(date);
  return {
    date: t(date >= 29 ? "repeat.dateSkips" : "repeat.date", { day }),
    weekday: t(`repeat.weekday.${week === -1 ? "last" : week}`, {
      weekday: weekdayName(kept?.weekday ?? weekdayOf(startsOn), "long", words),
    }),
  };
};

/**
 * The sheet's monthly options: the date, the weekday, and "On the last day"
 * when the first day is its month's last, or the choice already holds it (a
 * stored rule opened on another day keeps it).
 */
export const monthlyOptions = (
  startsOn: string,
  choice: Pick<RepeatChoice, "monthlyBy" | "keptWeekday">,
  words: Words = ENGLISH,
): { value: RepeatChoice["monthlyBy"]; label: string }[] => {
  const labels = monthlyLabels(startsOn, choice.keptWeekday, words);
  return [
    { value: "date", label: labels.date },
    { value: "weekday", label: labels.weekday },
    ...(isLastDayOfMonth(startsOn) || choice.monthlyBy === "lastDay"
      ? [{ value: "lastDay" as const, label: words.of(findText)("repeat.lastDay") }]
      : []),
  ];
};

/** A monthly choice's rule part, on the first day. */
const monthlyOf = (choice: RepeatChoice, startsOn: string): MonthlyBy => {
  if (choice.monthlyBy === "lastDay") return { by: "lastDay" };
  if (choice.monthlyBy === "date") return { by: "date", day: Number(startsOn.slice(8, 10)) };
  return {
    by: "weekday",
    nth: choice.keptWeekday?.nth ?? monthWeekOf(startsOn),
    weekday: choice.keptWeekday?.weekday ?? weekdayOf(startsOn),
  };
};

/** Where the field starts: no repeat, but weekly on the first day's weekday if picked, ending in three months or after 10. */
export const defaultChoice = (startsOn: string): RepeatChoice => ({
  preset: "none",
  interval: 1,
  unit: "weekly",
  weekdays: [weekdayOf(startsOn)],
  monthlyBy: "date",
  end: "never",
  until: addDays(startsOn, 91),
  count: 10,
});

/** The rule a choice makes, or null for Doesn't repeat. Weekly with no days is left for the rule check to refuse. */
export const choiceRule = (choice: RepeatChoice, startsOn: string): RepeatRule | null => {
  if (choice.preset === "none") return null;
  const freq: RepeatFreq = choice.preset === "custom" ? choice.unit : choice.preset;
  const interval = choice.preset === "custom" ? Math.max(1, Math.trunc(choice.interval) || 1) : 1;
  return {
    freq,
    interval,
    weekdays: freq === "weekly" ? WEEKDAYS.filter((d) => choice.weekdays.includes(d)) : [],
    monthly: freq === "monthly" ? monthlyOf(choice, startsOn) : null,
    end:
      choice.end === "on"
        ? { type: "on", until: choice.until }
        : choice.end === "after"
          ? { type: "after", count: Math.trunc(choice.count) }
          : { type: "never" },
  };
};

/**
 * The field's choice for a stored rule (editing a series' "This and later"):
 * the presets for every 1 day, week or month, else Custom; the end as it is.
 * An unreadable rule is the default.
 */
export const choiceOfRule = (rule: string, startsOn: string): RepeatChoice => {
  const base = defaultChoice(startsOn);
  const parsed = parseRule(rule);
  if (!parsed.ok) return base;
  const { freq, interval, weekdays, monthly, end } = parsed.rule;
  return {
    ...base,
    preset: interval === 1 ? freq : "custom",
    interval,
    unit: freq,
    weekdays: freq === "weekly" ? weekdays : base.weekdays,
    monthlyBy: monthly?.by ?? "date",
    ...(monthly?.by === "weekday" ? { keptWeekday: { nth: monthly.nth, weekday: monthly.weekday } } : {}),
    end: end.type,
    until: end.type === "on" ? end.until : base.until,
    count: end.type === "after" ? end.count : base.count,
  };
};

/** The weekdays toggle, keeping at least the one being turned on. */
export const toggleWeekday = (choice: RepeatChoice, day: Weekday): RepeatChoice => ({
  ...choice,
  weekdays: choice.weekdays.includes(day)
    ? choice.weekdays.filter((d) => d !== day)
    : [...choice.weekdays, day],
});

/** What a series takes from a draft's schedule: its first day and time in the recipient's zone, and its length. */
export const draftTiming = (
  schedule: Schedule,
  { entryTimeZone, recipientTimeZone }: { entryTimeZone: string; recipientTimeZone: string },
) => {
  const start = new Date(schedule.occurredAt);
  if (schedule.allDay) {
    // An all-day item's day is in its own zone.
    return {
      startsOn: localDate(schedule.occurredAt, entryTimeZone),
      startTime: null,
      allDay: true,
      timeZone: recipientTimeZone,
      durationMinutes: null,
    };
  }
  const minutes = schedule.endsAt
    ? Math.round((new Date(schedule.endsAt).getTime() - start.getTime()) / 60_000)
    : null;
  return {
    startsOn: dayInZone(start, recipientTimeZone),
    startTime: timeInZone(start, recipientTimeZone),
    allDay: false,
    timeZone: recipientTimeZone,
    durationMinutes: minutes && minutes > 0 ? minutes : null,
  };
};
