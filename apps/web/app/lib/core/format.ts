import type { Language } from "@caretook/data/language";

import { dayLabel } from "@caretook/data/domain";
import { common } from "@caretook/data/i18n";
import { localeFor } from "../i18n/locale";
import { activeLanguage, textOf } from "../i18n/text";

// Dates, times, numbers and lists as people read them, in the language in use
// (a component gets them bound to the live one: `useFormat`). Times show in the
// viewer's time zone, with the care recipient's time noted when their zone differs
// ("8:00 AM, 11:00 AM in New York").

let deviceTimeZone: string | null = null;

/**
 * The device's time zone, asked once, as `@internationalized/date`'s
 * `getLocalTimeZone` does: that package is 5.7 KB gz, and every /app page
 * loads this file (the bundle budget keeps it out of the shell).
 */
export const localTimeZone = () => (deviceTimeZone ??= new Intl.DateTimeFormat().resolvedOptions().timeZone);

// One formatter per locale and options, made once: building one is far slower
// than using it, and the timeline formats every row's time on each render (B-793).
const dateFormats = new Map<string, Intl.DateTimeFormat>();
const dateFormat = (language: Language, name: string, options: Intl.DateTimeFormatOptions) => {
  const key = `${language}|${name}|${options.timeZone ?? ""}`;
  let format = dateFormats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(localeFor(language), options);
    dateFormats.set(key, format);
  }
  return format;
};
const dayFormat = (language: Language) =>
  dateFormat(language, "day", { weekday: "long", month: "long", day: "numeric" });
const shortDayFormat = (language: Language) =>
  dateFormat(language, "short", { month: "short", day: "numeric" });
const timeFormat = (language: Language, timeZone?: string) =>
  dateFormat(language, "time", { hour: "numeric", minute: "2-digit", timeZone });

/** A date as a row, a heading or a notice names it: "Jun 9", "June 9", "Jun 9, 2026", "Wed, Nov 18", "Wed, Nov 18, 2026". */
const DATE_STYLES = {
  monthDay: { month: "short", day: "numeric" },
  longMonthDay: { month: "long", day: "numeric" },
  monthDayYear: { month: "short", day: "numeric", year: "numeric" },
  weekday: { weekday: "short", month: "short", day: "numeric" },
  weekdayYear: { weekday: "short", month: "short", day: "numeric", year: "numeric" },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;

/** The calendar date an instant falls on in `timeZone`. A day key's is its UTC one. */
export const formatDate = (
  at: string | number,
  style: keyof typeof DATE_STYLES,
  timeZone: string,
  language = activeLanguage(),
) => dateFormat(language, style, { ...DATE_STYLES[style], timeZone }).format(new Date(at));

/** Whether the reader writes the day before the month ("5/12" for December 5). */
export const isDayFirst = (language = activeLanguage()) =>
  dateFormat(language, "order", { day: "numeric", month: "numeric", timeZone: "UTC" })
    .formatToParts(0)
    .find(({ type }) => type === "day" || type === "month")?.type === "day";

/** The shared words, in a given language: whichever is on screen, they go with the formats around them. */
const words = (language: Language) => {
  const t = textOf(common);
  return (key: "today" | "yesterday" | "justNow") => t(`time.${key}`, { lng: language });
};

export const formatDay = (iso: string, language = activeLanguage()) => {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return words(language)("today");
  if (date.toDateString() === yesterday.toDateString()) return words(language)("yesterday");
  return dayFormat(language).format(date);
};

export const formatTime = (iso: string, language = activeLanguage()) =>
  timeFormat(language).format(new Date(iso));

/** An hour of the day alone, for a picker: "8 AM". */
export const formatHour = (hour: number, language = activeLanguage()) =>
  dateFormat(language, "hour", { hour: "numeric", timeZone: "UTC" }).format(Date.UTC(2000, 0, 1, hour));

/** Where the care recipient lives: their zone and, when set, the place as people say it ("Springfield, OR"). */
export type HomePlace = { timeZone: string | null; place: string | null };

/**
 * The time where the care recipient lives, when the device's zone differs; null
 * when it's the same or theirs isn't set. It names their place when one is set
 * ("1:15 PM in Springfield, OR"), else their zone's city ("in Los Angeles").
 */
export const formatTimeInZone = (
  iso: string,
  home: HomePlace | null | undefined,
  language = activeLanguage(),
) => {
  const timeZone = home?.timeZone;
  if (!timeZone || timeZone === localTimeZone()) return null;
  const place = home.place || (timeZone.split("/").at(-1)?.replaceAll("_", " ") ?? timeZone);
  const time = timeFormat(language, timeZone).format(new Date(iso));
  return textOf(common)("time.inPlace", { time, place, lng: language });
};

const relatives = new Map<Language, Intl.RelativeTimeFormat>();
const relative = (language: Language) => {
  let format = relatives.get(language);
  if (!format) {
    format = new Intl.RelativeTimeFormat(localeFor(language), { numeric: "auto", style: "narrow" });
    relatives.set(language, format);
  }
  return format;
};

/** How old a moment is in its largest whole unit, up to 6 days: null under a minute, "date" past that. */
const ageOf = (iso: string, now: number) => {
  const minutes = Math.round((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return null;
  if (minutes < 60) return { count: minutes, unit: "minute" } as const;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return { count: hours, unit: "hour" } as const;
  const days = Math.round(hours / 24);
  return days < 7 ? ({ count: days, unit: "day" } as const) : "date";
};

/** "just now", "25m ago", "3h ago", "yesterday", "4d ago", then a date. */
export const formatAgo = (iso: string, now = Date.now(), language = activeLanguage()) => {
  const age = ageOf(iso, now);
  if (!age) return words(language)("justNow");
  if (age === "date") return shortDayFormat(language).format(new Date(iso));
  return relative(language).format(-age.count, age.unit);
};

/**
 * `formatAgo` without its "ago", for a tight spot: "just now", "25m", "3h", "1d", then a date. Spanish is "25 min",
 * "3 h", "6 d" in every region: plain `es`, since Latin America's `Intl` days read "6 dd.". Give screen readers
 * `formatAgo`'s.
 */
export const formatAge = (iso: string, now = Date.now(), language = activeLanguage()) => {
  const age = ageOf(iso, now);
  if (!age || age === "date") return formatAgo(iso, now, language);
  return new Intl.NumberFormat(language === "en" ? localeFor(language) : language, {
    style: "unit",
    unit: age.unit,
    unitDisplay: language === "en" ? "narrow" : "short",
  }).format(age.count);
};

/** "a", "a and b", "a, b and c" (no comma before the last, which `Intl` would add in American English). */
export const formatList = (items: readonly string[], language = activeLanguage()) => {
  if (items.length <= 1) return items[0] ?? "";
  if (language === "es") return new Intl.ListFormat(localeFor(language)).format(items);
  const first = items.slice(0, -1).join(", ");
  return textOf(common)("time.and", { first, last: items.at(-1) ?? "", lng: language });
};

/** English as `en-GB` writes it, whatever the device's (the day before the month, no comma before a list's last). */
const britishFor = (language: Language) => (language === "en" ? "en-GB" : localeFor(language));

const orLists = new Map<Language, Intl.ListFormat>();

/** "a", "a or b", "a, b or c". English is `en-GB`'s, whatever the device's: no comma before the last. */
export const formatOrList = (items: readonly string[], language = activeLanguage()) => {
  let format = orLists.get(language);
  if (!format) {
    format = new Intl.ListFormat(britishFor(language), { type: "disjunction" });
    orLists.set(language, format);
  }
  return format.format(items);
};

const DAY_FIRST = {
  day: { day: "numeric", month: "short", year: "numeric" },
  moment: { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;

/** A day ("2 Mar 2026") or a moment ("19 Nov, 9:05") with the day first in English, in `timeZone` (else the device's). */
export const formatDayFirst = (
  at: string,
  style: keyof typeof DAY_FIRST,
  timeZone?: string,
  language = activeLanguage(),
) => new Date(at).toLocaleString(britishFor(language), { ...DAY_FIRST[style], timeZone });

/** A number, to `digits` decimals at most. */
export const formatNumber = (value: number, digits = 1, language = activeLanguage()) =>
  value.toLocaleString(localeFor(language), { maximumFractionDigits: digits });

/** The words a day heading takes from the catalog (`dayLabel`). */
export const dayWords = (language = activeLanguage()) => {
  const t = textOf(common);
  const word = (key: "today" | "yesterday" | "tomorrow") => t(`time.${key}`, { lng: language });
  return { today: word("today"), yesterday: word("yesterday"), tomorrow: word("tomorrow") };
};

/** A day heading: "Today", "Yesterday", "Tomorrow", else "Monday, Nov 16", with the year when it isn't `now`'s. */
export const formatDayLabel = (iso: string, timeZone: string, now: Date, language = activeLanguage()) =>
  dayLabel(iso, timeZone, now, localeFor(language), dayWords(language));
