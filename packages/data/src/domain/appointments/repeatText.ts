// A repeat rule's wording ("Every Mon, Wed, Fri at 6:00 · until 31 Jan"). The
// rule itself is `repeatRule.ts`, which imports no text. Pure and client-safe.

import type { RepeatRule, Weekday } from "./repeatRule";

import { planText } from "../../i18n/en/planText";
import { ENGLISH, type Words } from "../../i18n/words";
import { addDays } from "../core/entryTiming";
import { parseRule, WEEKDAYS } from "./repeatRule";

const DAY_NAMES: Record<Weekday, { short: string; long: string }> = {
  MO: { short: "Mon", long: "Monday" },
  TU: { short: "Tue", long: "Tuesday" },
  WE: { short: "Wed", long: "Wednesday" },
  TH: { short: "Thu", long: "Thursday" },
  FR: { short: "Fri", long: "Friday" },
  SA: { short: "Sat", long: "Saturday" },
  SU: { short: "Sun", long: "Sunday" },
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** 1 → "1st", 2 → "2nd", 11 → "11th", 22 → "22nd". */
export const ordinal = (n: number) => {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${{ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th"}`;
};

const dayFormats = new Map<string, Intl.DateTimeFormat>();
/** A UTC date's parts in another language's locale; English keeps its own words below. */
const utcFormat = (locale: string, name: string, options: Intl.DateTimeFormatOptions) => {
  const key = `${locale}|${name}`;
  let format = dayFormats.get(key);
  if (!format)
    dayFormats.set(key, (format = new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" })));
  return format;
};

export const weekdayName = (
  day: Weekday,
  style: "short" | "long" = "long",
  words: Words = ENGLISH,
): string =>
  words.language === "en"
    ? DAY_NAMES[day][style]
    : // 2024-01-01 is a Monday.
      utcFormat(words.locale ?? words.language, style, { weekday: style }).format(
        Date.UTC(2024, 0, 1 + WEEKDAYS.indexOf(day)),
      );

/** "HH:MM" → "6:00", "18:30" (the 24-hour clock, as the series stores it). */
const clock = (time: string) => {
  const [h, m] = time.split(":");
  return `${Number(h)}:${m}`;
};

/** "2027-01-31" → "31 Jan", or "31 Jan 2028" when it's more than a year after `startsOn` (or there's none). */
const shortDate = (day: string, startsOn: string | undefined, words: Words) => {
  const [y, m, d] = day.split("-").map(Number);
  const withYear = !startsOn || day > addDays(startsOn, 365);
  if (words.language !== "en")
    return utcFormat(words.locale ?? words.language, withYear ? "year" : "day", {
      day: "numeric",
      month: "short",
      year: withYear ? "numeric" : undefined,
    }).format(Date.UTC(y!, m! - 1, d));
  const year = withYear ? ` ${y}` : "";
  return `${d} ${MONTHS[m! - 1]}${year}`;
};

/** A rule's key in `repeat` and `line`, and the values it takes. */
export const repeatPart = (rule: RepeatRule, style: "short" | "long", words: Words) => {
  const t = words.of(planText);
  const names = rule.weekdays.length
    ? WEEKDAYS.filter((d) => rule.weekdays.includes(d)).map((d) => weekdayName(d, style, words))
    : [];
  const { monthly } = rule;
  if (rule.freq !== "monthly" || !monthly) return { key: rule.freq, names } as const;
  if (monthly.by === "lastDay") return { key: "monthlyLast", names } as const;
  if (monthly.by === "date")
    return {
      key: "monthlyDate",
      names,
      day: words.language === "en" ? ordinal(monthly.day) : String(monthly.day),
    } as const;
  return {
    key: "monthlyWeekday",
    names,
    week: t(`week.${monthly.nth === -1 ? "last" : monthly.nth}`),
    weekday: weekdayName(monthly.weekday, "long", words),
  } as const;
};

/** What a rule repeats on, without the time or the end: "Every Mon, Wed, Fri", "Monthly on the 2nd Tuesday". */
export const repeatPattern = (rule: RepeatRule, words: Words = ENGLISH): string => {
  const { key, names, ...values } = repeatPart(rule, "short", words);
  return words.of(planText)(`repeat.${key}`, {
    day: "",
    week: "",
    weekday: "",
    ...values,
    days: names.join(", "),
    count: rule.interval,
  });
};

export type RepeatTextInput = {
  rule: string;
  /** "HH:MM", or null when all day. */
  startTime: string | null;
  allDay?: boolean;
  /** The series' first day: an end date more than a year later shows its year. */
  startsOn?: string;
  /** Visits (events) or times (reminders) in "· 12 visits". */
  kind?: "event" | "note";
};

/**
 * The repeat in words: "Every Mon, Wed, Fri at 6:00 · until 31 Jan", "Every
 * 4 weeks on Tue at 9:00", "Monthly on the 2nd Tuesday", "Every 3 days ·
 * 12 visits". All-day series have no time. An unreadable rule is "Repeats".
 */
export const repeatText = (series: RepeatTextInput, words: Words = ENGLISH): string => {
  const t = words.of(planText);
  const parsed = parseRule(series.rule);
  if (!parsed.ok) return t("repeat.unreadable");
  const { rule } = parsed;
  const pattern = repeatPattern(rule, words);
  const repeat =
    !series.allDay && series.startTime
      ? t("repeat.at", { repeat: pattern, time: clock(series.startTime) })
      : pattern;
  return repeatEnd(rule, repeat, (day) => shortDate(day, series.startsOn, words), series.kind, words);
};

/** A repeat with its end: "… · until 31 Jan", "… · 12 visits". */
export const repeatEnd = (
  { end }: RepeatRule,
  repeat: string,
  dateOf: (day: string) => string,
  kind: RepeatTextInput["kind"],
  words: Words,
): string => {
  const t = words.of(planText);
  if (end.type === "on") return t("repeat.until", { repeat, date: dateOf(end.until) });
  if (end.type === "after")
    return t(kind === "note" ? "repeat.times" : "repeat.visits", { repeat, count: end.count });
  return repeat;
};
