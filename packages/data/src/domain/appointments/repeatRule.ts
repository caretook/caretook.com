// A series' repeat rule: the RRULE subset Caretook writes,
// as text and as a structured value, and visit ids; `repeatText.ts` has its
// wording, apart, because the app's startup loads this. Pure and client-safe, with no
// dependency: expanding a rule into visits needs `rrule`, which lives in
// `seriesVisits.ts` (its own entry, `@caretook/data/series`) so it stays off
// pages that never expand one.

import { uuidV5 } from "../core/uuidV5";

/** RRULE weekday codes, Monday first (the week starts on Monday: `WKST=MO`). */
export const WEEKDAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const REPEAT_FREQS = ["daily", "weekly", "monthly"] as const;
export type RepeatFreq = (typeof REPEAT_FREQS)[number];

/** Which week of the month: 1st to 5th, or the last (-1). */
export const MONTH_WEEKS = [1, 2, 3, 4, 5, -1] as const;
export type MonthWeek = (typeof MONTH_WEEKS)[number];

/** A monthly rule: on a date (the 15th), on the nth weekday (the 2nd Tuesday), or on the month's last day. */
export type MonthlyBy =
  { by: "date"; day: number } | { by: "weekday"; nth: MonthWeek; weekday: Weekday } | { by: "lastDay" };

/** When a series ends: never, on a local date (inclusive), or after a number of visits. */
export type RepeatEnd = { type: "never" } | { type: "on"; until: string } | { type: "after"; count: number };

export type RepeatRule = {
  freq: RepeatFreq;
  /** Every N days, weeks or months (1 to `SERIES_LIMITS.interval`). */
  interval: number;
  /** Weekly: the days, at least one (in `WEEKDAYS` order). Empty otherwise. */
  weekdays: Weekday[];
  /** Monthly: on a date, an nth weekday or the last day. Null otherwise. */
  monthly: MonthlyBy | null;
  end: RepeatEnd;
};

export const SERIES_LIMITS = {
  interval: 99,
  count: 500,
  title: 200,
  /**
   * A place, an event's too (`TIMELINE_LIMITS.place`): the longest "Name, address" a suggestion
   * joins. That is a provider's name (200), ", ", and an address (500) whose line breaks become
   * ", " (up to 249 more): 951. Not derived: those limits' modules need Zod, which this file
   * goes without; entryPlace.test.ts holds it to them.
   */
  place: 1000,
  providers: 20,
  /** An event's length: up to a day. */
  durationMinutes: 24 * 60,
} as const;

/** How far ahead a series' visits are written: through today + 90 days (device and server). */
export const SERIES_AHEAD_DAYS = 90;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const isDate = (value: string) => {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y!, m! - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m! - 1 && date.getUTCDate() === d;
};

const sortedDays = (days: readonly Weekday[]) => WEEKDAYS.filter((d) => days.includes(d));

// ---------------------------------------------------------------------------
// RRULE text
// ---------------------------------------------------------------------------

/** The rule as RRULE text: `FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR;UNTIL=20270131`. */
export const ruleText = (rule: RepeatRule) => {
  const parts = [`FREQ=${rule.freq.toUpperCase()}`, `INTERVAL=${rule.interval}`];
  if (rule.freq === "weekly") parts.push(`BYDAY=${sortedDays(rule.weekdays).join(",")}`);
  if (rule.freq === "monthly" && rule.monthly?.by === "date") parts.push(`BYMONTHDAY=${rule.monthly.day}`);
  if (rule.freq === "monthly" && rule.monthly?.by === "lastDay") parts.push("BYMONTHDAY=-1");
  if (rule.freq === "monthly" && rule.monthly?.by === "weekday")
    parts.push(`BYDAY=${rule.monthly.nth}${rule.monthly.weekday}`);
  if (rule.end.type === "after") parts.push(`COUNT=${rule.end.count}`);
  if (rule.end.type === "on") parts.push(`UNTIL=${rule.end.until.replaceAll("-", "")}`);
  return parts.join(";");
};

/** Why a rule can't be saved, worded for the form; null when it can. */
export type RuleProblem = string;

const intIn = (value: string | undefined, min: number, max: number) => {
  if (value === undefined || !/^-?\d+$/.test(value)) return null;
  const n = Number(value);
  return n >= min && n <= max ? n : null;
};

/**
 * RRULE text → the structured rule, or why it isn't one Caretook writes:
 * FREQ DAILY, WEEKLY or MONTHLY; INTERVAL; BYDAY (weekly: plain days;
 * monthly: one day with an ordinal); BYMONTHDAY (monthly: 1 to 31, or -1 for
 * the last day); COUNT or UNTIL (a date), never both. Anything else is refused.
 */
export const parseRule = (
  text: string,
): { ok: true; rule: RepeatRule } | { ok: false; problem: RuleProblem } => {
  const fail = (problem: string) => ({ ok: false as const, problem });
  const fields = new Map<string, string>();
  for (const part of text.trim().split(";")) {
    const [key, value, ...rest] = part.split("=");
    if (!key || value === undefined || rest.length || fields.has(key))
      return fail("This repeat isn't supported");
    fields.set(key.toUpperCase(), value.toUpperCase());
  }
  const known = ["FREQ", "INTERVAL", "BYDAY", "BYMONTHDAY", "COUNT", "UNTIL"];
  if ([...fields.keys()].some((k) => !known.includes(k))) return fail("This repeat isn't supported");

  const freq = fields.get("FREQ")?.toLowerCase();
  if (!REPEAT_FREQS.includes(freq as RepeatFreq)) return fail("Choose daily, weekly or monthly");

  const interval = fields.has("INTERVAL") ? intIn(fields.get("INTERVAL"), 1, SERIES_LIMITS.interval) : 1;
  if (interval === null) return fail(`Repeat every 1 to ${SERIES_LIMITS.interval}`);

  if (fields.has("COUNT") && fields.has("UNTIL"))
    return fail("End on a date or after a number of visits, not both");
  let end: RepeatEnd = { type: "never" };
  if (fields.has("COUNT")) {
    const count = intIn(fields.get("COUNT"), 1, SERIES_LIMITS.count);
    if (count === null) return fail(`End after 1 to ${SERIES_LIMITS.count} visits`);
    end = { type: "after", count };
  }
  if (fields.has("UNTIL")) {
    const raw = fields.get("UNTIL")!;
    const until = /^\d{8}$/.test(raw) ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}` : "";
    if (!isDate(until)) return fail("Enter a valid end date");
    end = { type: "on", until };
  }

  const byDay = fields.get("BYDAY");
  const byMonthDay = fields.get("BYMONTHDAY");
  const base = { interval, end };

  if (freq === "daily") {
    if (byDay !== undefined || byMonthDay !== undefined) return fail("This repeat isn't supported");
    return { ok: true, rule: { ...base, freq: "daily", weekdays: [], monthly: null } };
  }

  if (freq === "weekly") {
    if (byMonthDay !== undefined) return fail("This repeat isn't supported");
    const days = (byDay ?? "").split(",").filter(Boolean);
    if (!days.length) return fail("Choose at least one day");
    if (days.some((d) => !WEEKDAYS.includes(d as Weekday)) || new Set(days).size !== days.length)
      return fail("This repeat isn't supported");
    return {
      ok: true,
      rule: { ...base, freq: "weekly", weekdays: sortedDays(days as Weekday[]), monthly: null },
    };
  }

  // Monthly: a date, the last day, or one weekday with its week.
  if ((byDay === undefined) === (byMonthDay === undefined))
    return fail("Choose a date or a weekday in the month");
  if (byMonthDay === "-1")
    return { ok: true, rule: { ...base, freq: "monthly", weekdays: [], monthly: { by: "lastDay" } } };
  if (byMonthDay !== undefined) {
    const day = intIn(byMonthDay, 1, 31);
    if (day === null) return fail("Choose a date from 1 to 31");
    return { ok: true, rule: { ...base, freq: "monthly", weekdays: [], monthly: { by: "date", day } } };
  }
  const match = /^(-1|[1-5])(MO|TU|WE|TH|FR|SA|SU)$/.exec(byDay!);
  if (!match) return fail("Choose a date or a weekday in the month");
  const monthly: MonthlyBy = {
    by: "weekday",
    nth: Number(match[1]) as MonthWeek,
    weekday: match[2] as Weekday,
  };
  return { ok: true, rule: { ...base, freq: "monthly", weekdays: [], monthly } };
};

// ---------------------------------------------------------------------------
// Visit ids
// ---------------------------------------------------------------------------

/** The namespace for visit ids (a fixed, random UUID; never change it). */
export const SERIES_VISIT_NAMESPACE = "3f9b6a1e-2c4d-4b8a-9e7f-5d1c0a2b8e64";

/**
 * A visit's id: the version 5 UUID of its series and its local day, so a
 * device and the server writing the same visit land on one row.
 */
export const seriesVisitId = (seriesId: string, day: string) =>
  uuidV5(`${seriesId.toLowerCase()}:${day}`, SERIES_VISIT_NAMESPACE);

/**
 * The server's second id for a visit whose `seriesVisitId` another row holds
 * (another group's, under a device-chosen id: B-289): derived from the
 * series, the day and a fixed salt, so the day is never skipped and a second
 * top-up finds it by `(series_id, series_day)`. Never change the salt.
 */
export const seriesVisitFallbackId = (seriesId: string, day: string) =>
  uuidV5(`${seriesId.toLowerCase()}:${day}:taken`, SERIES_VISIT_NAMESPACE);
