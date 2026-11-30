import type { TimedEntry } from "./upcoming";

import { entryTiming } from "./upcoming";

// The time visit prep looks back over. Apart from visitPrep.ts, which words it, because the
// local queries load this and not the sentences.

const DAY_MS = 86_400_000;
/** With no past visit to start from, the window is the last 30 days. */
export const DEFAULT_WINDOW_DAYS = 30;

/** An event, with the providers linked to it. */
export type VisitEvent = TimedEntry & { title: string | null; providerIds: readonly string[] };

export type VisitWindow = {
  /** ISO 8601: where the window starts (the last visit's start, or 30 days back). */
  from: string;
  /** ISO 8601: now. */
  to: string;
  /** The past visit it starts from, or null for the 30-day default. */
  lastVisit: { id: string; title: string | null; occurredAt: string } | null;
};

/**
 * The window to prepare a visit from: since the last past, not cancelled
 * event linked to any of `providerIds`, else the last 30 days. `events` may
 * hold anything (the appointment itself, other providers' events): only past
 * ones linked to these providers count.
 */
export const visitWindow = ({
  providerIds,
  events,
  now,
}: {
  providerIds: readonly string[];
  events: readonly VisitEvent[];
  now: Date;
}): VisitWindow => {
  const wanted = new Set(providerIds);
  const last = events
    .filter(
      (e) => !e.cancelledAt && entryTiming(e, now) === "past" && e.providerIds.some((id) => wanted.has(id)),
    )
    .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())[0];
  return {
    from: last ? last.occurredAt : new Date(now.getTime() - DEFAULT_WINDOW_DAYS * DAY_MS).toISOString(),
    to: now.toISOString(),
    lastVisit: last ? { id: last.id, title: last.title, occurredAt: last.occurredAt } : null,
  };
};
