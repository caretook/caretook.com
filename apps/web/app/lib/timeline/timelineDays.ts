import { dayLabel } from "@caretook/data/domain";

// The timeline's day sections. Pure, so web:unit tests it.

/**
 * One day's section: its key (`day-<key>` ids), heading, the heading's phone
 * form (`shortDayLabel`) and entries, in list order.
 */
export type TimelineDay<T> = { key: string; label: string; short: string; entries: T[] };

// One formatter per zone: `toLocaleDateString` with options builds a new one on
// every call, and the timeline keys every row on each render (B-793: on a slow
// device that was a second of the first add after sign-in).
const dayKeyFormats = new Map<string, Intl.DateTimeFormat>();

/** A stable key for an instant's calendar day in `timeZone`: "2026-11-17". */
export const dayKeyIn = (iso: string, timeZone: string) => {
  let format = dayKeyFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-CA", { timeZone });
    dayKeyFormats.set(timeZone, format);
  }
  return format.format(new Date(iso));
};

const DAY_MS = 86_400_000;

/** A day key ("2026-11-17") moved by whole calendar days; DST can't shift it. */
export const shiftDayKey = (key: string, days: number) =>
  new Date(Date.parse(`${key}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** How many days before a day its baseline covers. */
export const BASELINE_DAYS = 7;

/**
 * An instant no later than the start of the baseline of the day `key` in any
 * time zone: midnight UTC a day earlier than the baseline's first day (zones
 * are at most 14 hours ahead). What the summaries' query reads from.
 */
export const baselineStart = (key: string) => `${shiftDayKey(key, -(BASELINE_DAYS + 1))}T00:00:00.000Z`;

const shortFormats = new Map<string, Intl.DateTimeFormat>();

/**
 * A day heading's phone form (B-999), for `dayKey` (as `dayKeyIn` keys it in
 * `timeZone`, the viewer's): "Today", "Yesterday" and "Tomorrow" as `dayLabel`
 * gives them, else the short weekday ("Wed, Nov 18"), with the year when it
 * isn't `now`'s ("Wed, Nov 18, 2025"). `dayLabel` (in `@caretook/data`) keeps
 * the full form, which shows from `sm` up and stays the heading's name.
 */
export const shortDayLabel = (dayKey: string, timeZone: string, now: Date, locale?: string) => {
  const [y, m, d] = dayKey.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = dayKeyIn(now.toISOString(), timeZone).split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const daysAgo = Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(y, m - 1, d)) / DAY_MS);
  if (daysAgo === 0) return "Today";
  if (daysAgo === 1) return "Yesterday";
  if (daysAgo === -1) return "Tomorrow";
  const withYear = y !== ty;
  const formatKey = `${locale ?? ""}|${withYear}`;
  let format = shortFormats.get(formatKey);
  if (!format) {
    // The key is already the viewer's calendar day: read it as that date in UTC.
    format = new Intl.DateTimeFormat(locale, {
      timeZone: "UTC",
      weekday: "short",
      month: "short",
      day: "numeric",
      year: withYear ? "numeric" : undefined,
    });
    shortFormats.set(formatKey, format);
  }
  return format.format(Date.UTC(y, m - 1, d, 12));
};

/** The hour a past day's adds start at (the + on its heading): midday. */
const DAY_START_HOUR = 12;

/**
 * When an add from a day's + starts (`dayKey`, the viewer's day in
 * `timeZone`, as `dayKeyIn` keys it): now for today, else 12:00 that day in
 * the zone (DST changes happen at night, so midday is always on the clock).
 */
export const dayStartAt = (dayKey: string, timeZone: string, now: Date): string => {
  if (dayKey === dayKeyIn(now.toISOString(), timeZone)) return now.toISOString();
  const [y, m, d] = dayKey.split("-").map(Number) as [number, number, number];
  const wall = Date.UTC(y, m - 1, d, DAY_START_HOUR);
  // The zone's offset at that moment: its wall clock read as UTC, less the moment.
  const offsetAt = (t: number) => {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
        .formatToParts(t)
        .map((p) => [p.type, p.value]),
    );
    const read = Date.UTC(
      +parts.year!,
      +parts.month! - 1,
      +parts.day!,
      +parts.hour!,
      +parts.minute!,
      +parts.second!,
    );
    return read - t;
  };
  const guess = wall - offsetAt(wall);
  return new Date(wall - offsetAt(guess)).toISOString();
};

/**
 * Consecutive entries grouped by calendar day in `timeZone` (the viewer's),
 * labelled by `dayLabel` ("Today", "Yesterday", "Monday, Nov 16") and, for
 * phones, `shortDayLabel` ("Mon, Nov 16"). The list
 * is already in time order, so a day that comes back later (an entry out of
 * order) starts a new section rather than reordering anything.
 */
export const groupByDay = <T extends { occurredAt: string }>(
  entries: T[],
  timeZone: string,
  now: Date,
  locale?: string,
): TimelineDay<T>[] => {
  const days: TimelineDay<T>[] = [];
  for (const entry of entries) {
    const key = dayKeyIn(entry.occurredAt, timeZone);
    const last = days.at(-1);
    if (last?.key === key) last.entries.push(entry);
    else
      days.push({
        key,
        label: dayLabel(entry.occurredAt, timeZone, now, locale),
        short: shortDayLabel(key, timeZone, now, locale),
        entries: [entry],
      });
  }
  return days;
};

/** One row of a day section: an entry, or a care period's boundary marker. */
export type TimelineItem<E, M> =
  | { type: "entry"; key: string; occurredAt: string; entry: E }
  | { type: "marker"; key: string; occurredAt: string; marker: M };

/**
 * The day sections with the boundary markers placed at their moments
 * (`lib/care-periods/periodMarkers` picks which). Both lists are newest first. An entry
 * at a marker's exact moment is in the new period, so it sits above the
 * marker. A day with only a marker gets its own section.
 */
export const withMarkers = <
  E extends { id: string; occurredAt: string },
  M extends { id: string; at: string },
>(
  days: TimelineDay<E>[],
  markers: readonly M[],
  timeZone: string,
  now: Date,
  locale?: string,
): TimelineDay<TimelineItem<E, M>>[] => {
  const entries = days.flatMap((d) => d.entries);
  const items: TimelineItem<E, M>[] = [];
  const asMarker = (marker: M): TimelineItem<E, M> => ({
    type: "marker",
    key: `marker-${marker.id}`,
    occurredAt: marker.at,
    marker,
  });
  let m = 0;
  for (const entry of entries) {
    const at = new Date(entry.occurredAt).getTime();
    while (m < markers.length && new Date(markers[m]!.at).getTime() > at) items.push(asMarker(markers[m++]!));
    items.push({ type: "entry", key: entry.id, occurredAt: entry.occurredAt, entry });
  }
  while (m < markers.length) items.push(asMarker(markers[m++]!));
  return groupByDay(items, timeZone, now, locale);
};
