// A day heading in a zone ("Today", "Yesterday", "Monday, Nov 16"). Pure, shared with the
// connector's wording.

import { dateTimeFormatOf } from "./dateFormat";
import { DAY_MS } from "./time";

/** A machine format (en-US whatever the language): the calendar day an instant falls on in a zone, as a UTC-midnight timestamp (so days subtract evenly). */
const dayFormat = dateTimeFormatOf({ year: "numeric", month: "numeric", day: "numeric" });

/** The heading's day, in the caller's locale, and with the year. */
const LABEL = { weekday: "long", month: "short", day: "numeric" } as const;
const labelFormat = dateTimeFormatOf(LABEL);
const labelYearFormat = dateTimeFormatOf({ ...LABEL, year: "numeric" });

const calendarDay = (date: Date, timeZone: string) => {
  const parts = dayFormat("en-US", timeZone).formatToParts(date);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: part("year"), day: Date.UTC(part("year"), part("month") - 1, part("day")) };
};

/**
 * A timeline day heading in the viewer's zone: "Today", "Yesterday", "Tomorrow", then
 * "Monday, Nov 16", with the year ("Monday, Nov 16, 2025") when it isn't
 * `now`'s. Days are compared as calendar days in `timeZone`, never as 24-hour
 * spans, so it holds around midnight and across a DST change.
 */
export const dayLabel = (
  iso: string,
  timeZone: string,
  now: Date,
  locale?: string,
  words = { today: "Today", yesterday: "Yesterday", tomorrow: "Tomorrow" },
) => {
  const date = new Date(iso);
  const then = calendarDay(date, timeZone);
  const today = calendarDay(now, timeZone);
  const daysAgo = Math.round((today.day - then.day) / DAY_MS);
  if (daysAgo === 0) return words.today;
  if (daysAgo === 1) return words.yesterday;
  if (daysAgo === -1) return words.tomorrow;
  return (then.year === today.year ? labelFormat : labelYearFormat)(locale, timeZone).format(date);
};
