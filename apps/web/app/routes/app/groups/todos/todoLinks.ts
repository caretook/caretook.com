import type { Words } from "@caretook/data/i18n";
import type { TimedEntry } from "../../../../lib/appointments/upcoming";

import { timeRange } from "../../../../lib/appointments/upcomingLabels";
import { dayNames } from "../../../../lib/todos/entryTodoDisplay";
import { activeWords } from "../../../../lib/i18n/useWords";
import { dayLabel } from "@caretook/data/domain";
import { todoPages } from "@caretook/data/i18n";

// The todo sheet's links, their pure parts (web:unit tests it, so imports
// stay relative): when an event is, and what a chosen link's chip says. The
// choices come from the shared "Link to" box (`LinkToBox`).

/** How far back the sheet's loader reads events: the last 30 days'. */
export const RECENT_EVENT_DAYS = 30;

type Where = { locale?: string; timeZone?: string };

// --- Events ------------------------------------------------------------------

/** An event as a link shows it. */
export type PickableEvent = TimedEntry & {
  kind: string;
  title: string | null;
  deletedAt: string | null;
};

/** When an event is, in a line: "Tomorrow 10:30 AM–11:15 AM", "Friday, Nov 21 · All day". */
export const eventWhen = (
  event: PickableEvent,
  now: Date,
  where: Where = {},
  words: Words = activeWords(),
) => {
  const t = words.of(todoPages);
  const zone = where.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  // An all-day event's day is its own zone's.
  const day = dayLabel(
    event.occurredAt,
    event.allDay ? event.timeZone : zone,
    now,
    where.locale ?? words.locale,
    dayNames(words),
  );
  return event.allDay
    ? t("links.eventAllDay", { day })
    : t("links.eventWhen", { day, time: timeRange(event, where, words.language) });
};

// --- Chips -------------------------------------------------------------------

/** What a link to a deleted provider or medication reads: a delete scrubs its name. */
export const removedItem = (words: Words = activeWords()) => words.of(todoPages)("links.removed");

/** A chosen link's chip: its name, greyed "Removed item" once deleted; "Cancelled" kept on an appointment. */
export const chosenLinkChip = (
  chosen: { label: string; deleted?: boolean; cancelled?: boolean } | null,
  fallback: string,
  words: Words = activeWords(),
): { label: string; muted: boolean } => {
  if (!chosen) return { label: fallback, muted: true };
  if (chosen.deleted) return { label: removedItem(words), muted: true };
  if (chosen.cancelled)
    return { label: words.of(todoPages)("links.cancelled", { name: chosen.label }), muted: true };
  return { label: chosen.label, muted: false };
};
