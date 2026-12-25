import type { TimedEntry } from "./upcoming";

import { dayKeyIn } from "../timeline/timelineDays";
import { dayLinkPath } from "../timeline/timelineLinks";
import { timelineUrls } from "../timeline/urls";
import { isUpcoming } from "./upcoming";
import { appointmentUrls } from "./urls";

// Where an event opened from the Planner goes back to (B-690). The Planner's
// Add > Event and its rows put the opener in the entry page's history state;
// the page's back link (and a delete) then return to the Planner instead of
// the Timeline (a new event saved with a past time still goes to the
// Timeline, at its day, where past events are). History state survives a reload; a
// direct link or bookmark has none, so it keeps the Timeline. Pure;
// unit-tested in web:unit.

/** The opener, as the entry page reads it from history state. */
export type PlannerReturn = {
  /** The opener's URL, path and search: the tab and its filters. */
  from: string;
  /** Added from the Planner's Add menu (a new event), not opened from a row. */
  added: boolean;
  /** The opener's history index, when known: Back to it is a history step, so its scroll comes back. */
  idx: number | null;
};

type ReturnState = { plannerReturn: PlannerReturn };

/** The history state for an entry page opened from the Planner (merged into `extra`, such as "Only this visit"). */
export const plannerReturnState = <T extends object>(ret: PlannerReturn, extra?: T) =>
  ({ ...extra, plannerReturn: ret }) as T & ReturnState;

/** The opener in history state, or null (opened any other way). */
export const plannerReturnFrom = (state: unknown): PlannerReturn | null => {
  if (!state || typeof state !== "object") return null;
  const ret = (state as { plannerReturn?: unknown }).plannerReturn;
  if (!ret || typeof ret !== "object") return null;
  const { from, added, idx } = ret as Record<string, unknown>;
  // Only a path in this app: never another origin.
  if (typeof from !== "string" || !from.startsWith("/") || from.startsWith("//")) return null;
  return { from, added: added === true, idx: typeof idx === "number" ? idx : null };
};

/**
 * Where to go back to, and which screen that is (the link's label). A new
 * event, once it's saved, goes where its time belongs now: Upcoming (in
 * progress and today's all-day count, the Planner's own rule), or the
 * Timeline once it's past; an unsaved draft and an existing event go back to
 * the exact opener, even after a time edit. The Timeline opens at today, so a
 * past day's event is jumped to (`jump`: `?day=`, its day in `viewerZone`, as
 * the Timeline lists it); one from earlier today, or `gone` (deleted), isn't.
 */
export const plannerReturnTo = (
  ret: PlannerReturn,
  {
    groupId,
    entry,
    stored,
    gone,
    viewerZone,
    now,
  }: { groupId: string; entry: TimedEntry; stored: boolean; gone: boolean; viewerZone: string; now: Date },
): { to: string; where: "planner" | "timeline"; jump: boolean } => {
  if (!ret.added || !stored) return { to: ret.from, where: "planner", jump: false };
  if (isUpcoming(entry, now)) return { to: appointmentUrls.planner(groupId), where: "planner", jump: false };
  const day = dayKeyIn(entry.occurredAt, viewerZone);
  const jump = !gone && day < dayKeyIn(now.toISOString(), viewerZone);
  return {
    to: jump ? dayLinkPath(groupId, day) : timelineUrls.timeline(groupId),
    where: "timeline",
    jump,
  };
};

/** Whether going back is one step back in history: the page sits right after its opener, and goes there (any opener: lib/timeline/entryOrigin.ts's too). */
export const backIsHistoryStep = (
  ret: Pick<PlannerReturn, "from" | "idx">,
  url: string,
  currentIdx: unknown,
) => ret.idx !== null && url === ret.from && currentIdx === ret.idx + 1;
