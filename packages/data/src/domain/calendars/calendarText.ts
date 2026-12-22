import type { CalendarItem } from "./calendarItems";
import type { ShareLevel } from "../../db/schema/calendars/calendarRules";
import type { Words } from "../../i18n/words";

import { localDate } from "../core/entryTiming";
import { startOfDay } from "../core/zonedDay";
import { localTime } from "../todos/todoRules";
import { calendar } from "../../i18n/en/calendar";
import { localeOf, SOURCE_LANGUAGE } from "../../i18n/namespace";
import { ENGLISH } from "../../i18n/words";

// What a calendar item says outside Caretook: the email's
// subject and body, the feed's and Google's event. Generic by default:
// "Event for Edie", the time and a link back, and nothing else. With
// `details` (shareLevel), the title, place and providers' names are added.
// It never says more: a CalendarItem carries no note text to say. In the
// member's language: `words` last, English without it.

const dayFormats = new Map<string, Intl.DateTimeFormat>();
const dayFormat = (locale: string) => {
  let format = dayFormats.get(locale);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, {
      timeZone: "UTC",
      weekday: "short",
      month: "short",
      day: "numeric",
    });
    dayFormats.set(locale, format);
  }
  return format;
};

/** Where `words` has no locale of its own: US English, or the language's own. */
const localeIn = (words: Words) =>
  words.locale ?? (words.language === SOURCE_LANGUAGE ? "en-US" : localeOf(words.language));

/** "2026-11-19" → "Thu, Nov 19" ("jue, 19 nov" in Spanish). */
const dayText = (day: string, words: Words) => {
  const [y, m, d] = day.split("-").map(Number);
  return dayFormat(localeIn(words)).format(new Date(Date.UTC(y!, m! - 1, d)));
};

const zoneFormats = new Map<string, Intl.DateTimeFormat>();
/**
 * The zone's short name at an instant: "PST", "PDT", or `Intl`'s "GMT+1" where there's no US one.
 * The same in every language: a zone's abbreviation is a name, not a word.
 */
const zoneName = (instant: string, timeZone: string) => {
  let format = zoneFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" });
    zoneFormats.set(timeZone, format);
  }
  return format.formatToParts(new Date(instant)).find((part) => part.type === "timeZoneName")!.value;
};

const clockFormats = new Map<string, Intl.DateTimeFormat>();
const clockFormat = (locale: string, timeZone: string) => {
  const key = `${locale}|${timeZone}`;
  let format = clockFormats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, { timeZone, hour: "numeric", minute: "2-digit" });
    clockFormats.set(key, format);
  }
  return format;
};

/** A time of day in pieces: "9:00" and "AM" ("9:00" and "a.m." in Spanish; no period on a 24-hour clock). */
const clock = (instant: string, timeZone: string, words: Words) => {
  if (words.language === SOURCE_LANGUAGE) {
    // English writes "9:00 AM" by hand: `Intl` puts a narrow no-break space before the AM.
    const [h, m] = localTime(instant, timeZone).split(":");
    const hour = Number(h);
    return { time: `${hour % 12 || 12}:${m}`, period: hour < 12 ? "AM" : "PM" };
  }
  const parts = clockFormat(localeIn(words), timeZone).formatToParts(new Date(instant));
  const at = parts.findIndex((part) => part.type === "dayPeriod");
  const time = (at < 0 ? parts : parts.slice(0, at))
    .map((part) => part.value)
    .join("")
    .trim();
  return { time, period: at < 0 ? "" : parts[at]!.value };
};

/** An instant in a zone, in pieces: its day, "9:00", "AM" and "PST". */
const moment = (instant: string, timeZone: string, words: Words) => ({
  day: localDate(instant, timeZone),
  ...clock(instant, timeZone, words),
  zone: zoneName(instant, timeZone),
});

const withPeriod = ({ time, period }: { time: string; period: string }) =>
  period ? `${time} ${period}` : time;

/** A time of day alone, as every push writes it: "9:00 AM" ("9:00 a.m." in Spanish). */
export const pushClock = (instant: string, timeZone: string, words: Words) =>
  withPeriod(clock(instant, timeZone, words));

/**
 * When it is, in `timeZone`: "Thu, Nov 19 · 9:00–10:00 AM PST", "Thu, Nov 19
 * · 11:30 AM–1:00 PM PST", "Thu, Nov 19 · All day" (no zone), "Thu, Nov 19 ·
 * 9:00 AM PST" (a todo: its end is made up, so it isn't shown), or "Thu, Nov
 * 19 10:00 PM – Fri, Nov 20 1:00 AM PST" across midnight. A range across a
 * clock change names the zone at each end, since one name would misstate one.
 * In `words`' language (English by default).
 */
export const calendarWhen = (
  item: Pick<CalendarItem, "kind" | "allDay" | "start" | "end">,
  timeZone: string,
  words: Words = ENGLISH,
) => {
  const t = words.of(calendar);
  if (item.allDay) {
    const last = localDate(Date.parse(`${item.end}T00:00:00Z`) - 1, "UTC");
    return last === item.start
      ? t("when.allDay", { day: dayText(item.start, words) })
      : t("when.allDays", { from: dayText(item.start, words), to: dayText(last, words) });
  }
  const start = moment(item.start, timeZone, words);
  const from = withPeriod(start);
  const fromDay = dayText(start.day, words);
  if (item.kind !== "appointment") return t("when.at", { day: fromDay, time: from, zone: start.zone });
  const end = moment(item.end, timeZone, words);
  const to = withPeriod(end);
  const toDay = dayText(end.day, words);
  const sameDay = end.day === start.day;
  if (end.zone !== start.zone) {
    return sameDay
      ? t("when.rangeZones", { day: fromDay, from, fromZone: start.zone, to, toZone: end.zone })
      : t("when.overnightZones", { fromDay, from, fromZone: start.zone, toDay, to, toZone: end.zone });
  }
  if (!sameDay) return t("when.overnight", { fromDay, from, toDay, to, zone: end.zone });
  // The period once when both ends share it: "9:00–10:00 AM".
  return t("when.range", {
    day: fromDay,
    from: start.period === end.period ? start.time : from,
    to,
    zone: end.zone,
  });
};

export type CalendarText = {
  /** The one line: an email's subject, an event's summary. */
  summary: string;
  /** When, in the zone asked for. */
  when: string;
  /** The place (details only). */
  location: string | null;
  /** The body: when, providers (details only), and the link back. */
  description: string;
};

/**
 * The wording of `item` at `level`, its times in `timeZone` (the item's own
 * by default; reminders pass the member's), in `words`' language (English
 * by default). Generic text never holds the title, place or providers.
 */
export const calendarText = (
  item: CalendarItem,
  level: ShareLevel,
  timeZone = item.timeZone,
  words: Words = ENGLISH,
): CalendarText => {
  const t = words.of(calendar);
  const details = level === "details";
  const title = details ? item.title : null;
  const kind = item.kind === "appointment" ? "appointment" : "todo";
  const name = item.recipientName;
  const group = item.status === "cancelled" ? "cancelled" : "summary";
  const summary = title ? t(`${group}.${kind}Titled`, { name, title }) : t(`${group}.${kind}`, { name });
  const when = calendarWhen(item, timeZone, words);
  const providers =
    details && item.providers.length
      ? t("description.providers", { names: item.providers.join(", ") })
      : null;
  const lines = [when, providers, t("description.link", { url: item.appUrl })].filter(
    (line) => line !== null,
  );
  return {
    summary,
    when,
    location: details ? item.place : null,
    description: lines.join("\n"),
  };
};

/** A reminder push's words: a fixed title and only when, never what. */
export type ReminderPushText = { title: string; body: string };

/** The local day after `day` ("2026-11-19" → "2026-11-20"). */
const nextDay = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + 1)).toISOString().slice(0, 10);
};

/** The day a reminder's item is on in `timeZone`, and how it is named at `now`: today, tomorrow, or by its date. */
const pushDay = (item: Pick<CalendarItem, "start" | "allDay">, timeZone: string, now: Date) => {
  // An all-day item's start is its date at midnight UTC.
  const day = item.allDay ? item.start.slice(0, 10) : localDate(item.start, timeZone);
  const today = localDate(now.toISOString(), timeZone);
  const tomorrow = nextDay(today);
  return { day, tomorrow, which: day === today ? "today" : day === tomorrow ? "tomorrow" : "on" } as const;
};

/**
 * Until when a reminder's words written at `now` are true (ISO): "today" and
 * "tomorrow" stop at the local midnight after, and none outlives `expiresAt`
 * (the event's start). A phone that comes back later must not show them.
 */
export const reminderPushUntil = (
  item: Pick<CalendarItem, "start" | "allDay">,
  timeZone: string,
  now: Date,
  expiresAt: string,
): string => {
  const { which, tomorrow } = pushDay(item, timeZone, now);
  if (which === "on") return expiresAt;
  const midnight = startOfDay(tomorrow, timeZone);
  return midnight.getTime() < Date.parse(expiresAt) ? midnight.toISOString() : expiresAt;
};

/**
 * What a reminder says on a lock screen, in `timeZone` at `now`: "Event today
 * at 3:00 PM", "Event tomorrow at 9:00 AM", "Event today" (all day), and a
 * todo's "Todo due today at 3:00 PM", "Todo due today". Never a
 * title, place, name or provider, whatever the member shares: anyone near the
 * phone can read it, and Apple's and Google's push services carry it. The
 * details are a tap away.
 */
export const reminderPushText = (
  item: Pick<CalendarItem, "kind" | "start" | "allDay">,
  timeZone: string,
  now: Date,
  words: Words = ENGLISH,
): ReminderPushText => {
  const t = words.of(calendar);
  const { day, which } = pushDay(item, timeZone, now);
  const time = item.allDay ? "" : pushClock(item.start, timeZone, words);
  const kind = item.kind === "todo" ? "todo" : "event";
  const body = item.allDay
    ? t(`push.${kind}.${which}AllDay`, { day: dayText(day, words) })
    : t(`push.${kind}.${which}`, { day: dayText(day, words), time });
  return { title: t("push.title"), body };
};
