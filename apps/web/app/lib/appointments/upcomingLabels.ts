import type { Language } from "@caretook/data/language";
import type { TimedEntry } from "./upcoming";

import { isUnnamedEvent } from "../live-notes/liveEntry";
import { entryTiming } from "./upcoming";
import { dayLabel } from "@caretook/data/domain";
import { events } from "@caretook/data/i18n";
import { dayWords } from "../core/format";
import { localeFor } from "../i18n/locale";
import { activeLanguage, textOf } from "../i18n/text";

// The words for appointments: time ranges, "Now · until …",
// "Cancelled", "Rescheduled to …" and the Next strip. Words, dates and
// times are in `language` (the one in use unless given); `locale` and `timeZone`
// are passed in by tests and print pages (screens leave them to the device).
// Unit-tested in web:unit.

type Where = { locale?: string; timeZone?: string };

const timeOf = (iso: string, { locale, timeZone }: Where, language: Language) =>
  new Intl.DateTimeFormat(locale ?? localeFor(language), {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(iso));

/** An entry's time: "10:30 AM", "10:30 AM–11:15 AM" with an end, or "All day". */
export const timeRange = (entry: TimedEntry, where: Where = {}, language = activeLanguage()) => {
  if (entry.allDay) return textOf(events)("allDay", { lng: language });
  const start = timeOf(entry.occurredAt, where, language);
  return entry.endsAt ? `${start}–${timeOf(entry.endsAt, where, language)}` : start;
};

/** An item in progress: "Now · until 11:15 AM" (or just "Now" without an end). */
export const nowLabel = (entry: TimedEntry, where: Where = {}, language = activeLanguage()) =>
  entry.endsAt
    ? textOf(events)("nowUntil", { time: timeOf(entry.endsAt, where, language), lng: language })
    : textOf(events)("now", { lng: language });

/** "Cancelled" for a cancelled event, else null. */
export const cancelledLabel = (entry: Pick<TimedEntry, "cancelledAt">, language = activeLanguage()) =>
  entry.cancelledAt ? textOf(events)("cancelled", { lng: language }) : null;

/** Where a cancelled event moved to: "Rescheduled to Tue, Dec 1". */
export const rescheduledLabel = (
  to: Pick<TimedEntry, "occurredAt">,
  where: Where = {},
  language = activeLanguage(),
) =>
  textOf(events)("rescheduledTo", {
    day: new Intl.DateTimeFormat(where.locale ?? localeFor(language), {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: where.timeZone,
    }).format(new Date(to.occurredAt)),
    lng: language,
  });

/** What an upcoming item is called: its title, else "Event" (an event saved without a name too). */
export const upcomingTitle = (
  entry: { kind: string; title?: string | null },
  language = activeLanguage(),
) => {
  const title = isUnnamedEvent(entry.kind, entry.title) ? null : entry.title?.trim();
  return title || textOf(events)("unnamed", { lng: language });
};

/** The Today card's next line: an unnamed event still ahead is "Upcoming event". */
export const nextEventTitle = (
  entry: TimedEntry & { kind: string; title?: string | null },
  now: Date,
  language = activeLanguage(),
) =>
  isUnnamedEvent(entry.kind, entry.title) && entryTiming(entry, now) === "upcoming"
    ? textOf(events)("upcomingEvent", { lng: language })
    : upcomingTitle(entry, language);

/**
 * When an upcoming item is, in a line: "Tomorrow 10:30 AM", "Friday, Nov 20"
 * for an all-day item, or "Now · until 11:15 AM" while it's in progress.
 */
export const upcomingWhen = (
  entry: TimedEntry,
  now: Date,
  where: Where = {},
  language = activeLanguage(),
) => {
  // A machine read: the device's zone, whatever the locale.
  const zone = where.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const start = new Date(entry.occurredAt).getTime();
  if (!entry.allDay && start <= now.getTime()) return nowLabel(entry, where, language);
  // An all-day item's day is its own zone's.
  const day = dayLabel(
    entry.occurredAt,
    entry.allDay ? entry.timeZone : zone,
    now,
    where.locale ?? localeFor(language),
    dayWords(language),
  );
  return entry.allDay
    ? day
    : textOf(events)("atShort", {
        day,
        time: timeOf(entry.occurredAt, where, language),
        lng: language,
      });
};

/**
 * The Next strip: "Next: Dr. Alvarez · Tomorrow 10:30 AM · +3 more". Null
 * when nothing is upcoming (the strip hides).
 */
export const nextStripText = (
  { next, more }: { next: (TimedEntry & { kind: string; title?: string | null }) | null; more: number },
  now: Date,
  where: Where = {},
  titleOf?: (entry: TimedEntry & { kind: string; title?: string | null }) => string,
  language = activeLanguage(),
) => {
  if (!next) return null;
  const t = textOf(events);
  const title = titleOf ? titleOf(next) : upcomingTitle(next, language);
  const parts = [t("next", { title, lng: language }), upcomingWhen(next, now, where, language)];
  if (more > 0) parts.push(t("more", { count: more, lng: language }));
  return parts.join(" · ");
};
