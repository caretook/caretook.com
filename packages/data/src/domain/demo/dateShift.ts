// Moving dates by whole days: instants (keeping the wall-clock time in a zone),
// calendar dates and repeat rules. Pure: no database, no clock; the caller
// passes the days and the zone. Client-safe.

import { addDays } from "../core/entryTiming";
import { DAY_MS } from "../core/time";
import { zonedInstant, dayInZone } from "../core/zonedDay";
import { zoneParts } from "../core/zoneParts";

const dayNumber = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1) / DAY_MS;
};

/** Whole days from one "YYYY-MM-DD" to another (negative when `toDay` is earlier). */
export const daysBetween = (fromDay: string, toDay: string) =>
  Math.round(dayNumber(toDay) - dayNumber(fromDay));

/**
 * The instant `days` calendar days later in `zone`, at the same wall-clock time
 * (the UTC offset follows the zone's clock changes). An ISO string in UTC out;
 * milliseconds are kept only when the input had them.
 */
export const moveInstant = (iso: string, days: number, zone: string) => {
  const at = new Date(iso);
  const { time, asUtc } = zoneParts(at, zone);
  const day = dayInZone(at, zone);
  const seconds = new Date(asUtc).getUTCSeconds();
  const millis = ((at.getTime() % 1000) + 1000) % 1000;
  const moved = new Date(zonedInstant(addDays(day, days), time, zone).getTime() + seconds * 1000 + millis);
  const out = moved.toISOString();
  return /\.\d/.test(iso) ? out : out.replace(/\.\d{3}Z$/, "Z");
};

/** A "YYYY-MM-DD" date moved by `days`. */
export const moveDate = (date: string, days: number) => addDays(date, days);

const WEEKDAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

const turnWeekday = (part: string, days: number) => {
  const match = /^([+-]?\d*)(MO|TU|WE|TH|FR|SA|SU)$/.exec(part.trim());
  if (!match) return part;
  const index = WEEKDAYS.indexOf(match[2]!);
  const turned = WEEKDAYS[(((index + days) % 7) + 7) % 7]!;
  return `${match[1]}${turned}`;
};

const moveUntil = (value: string, days: number) => {
  const match = /^(\d{4})(\d{2})(\d{2})(.*)$/.exec(value);
  if (!match) return value;
  const moved = addDays(`${match[1]}-${match[2]}-${match[3]}`, days).replaceAll("-", "");
  return `${moved}${match[4]}`;
};

/**
 * An RRULE text (no DTSTART) moved by `days`: each BYDAY weekday turned by
 * `days` mod 7 (an ordinal kept), an UNTIL moved (date or date-time form kept),
 * BYMONTHDAY and every other part unchanged.
 */
export const moveRule = (rule: string, days: number) =>
  rule
    .split(";")
    .map((part) => {
      const eq = part.indexOf("=");
      if (eq < 0) return part;
      const name = part.slice(0, eq);
      const value = part.slice(eq + 1);
      const key = name.toUpperCase();
      if (key === "BYDAY")
        return `${name}=${value
          .split(",")
          .map((p) => turnWeekday(p, days))
          .join(",")}`;
      if (key === "UNTIL") return `${name}=${moveUntil(value, days)}`;
      return part;
    })
    .join(";");
