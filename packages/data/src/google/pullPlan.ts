import type { GroupRoleName } from "../constants/roles";
import type { GoogleEvent, GoogleEventTime } from "./client";

import { UID_PROPERTY } from "./client";
import type { CalendarItem } from "../domain/calendars/calendarItems";
import { calendarWindow, googleWindow } from "../domain/calendars/calendarItems";
import { dayStart, localDate } from "../domain/core/entryTiming";
import { canChangeEntry, canLogEntry } from "../domain/timeline/entryRules";
import { isTodoWriter, localTime } from "../domain/todos/todoRules";

// What a change pulled from a member's Google calendar means for Caretook
// pure: one action per changed event, which the
// pull (calendarPullService) applies through the services as that member.
//
// - **Our echo** (the etag we stored at the push), or an event whose times
//   already match the item: ignore. Only times come back; a title, place or
//   description edited in Google is left as it is (out of scope).
// - **A delete of anything that has started** (an event or a todo, in a
//   repeat or not; an all-day one from the start of its day): ignored, for
//   every role. Tidying a calendar never rewrites the record, and the event
//   stays deleted in Google unless the item later changes in Caretook.
// - **An appointment:** a time change updates its start, end and all-day; a
//   delete of an upcoming one cancels it. On a series visit the change is
//   "Only this visit" (it detaches); a visit that has already started keeps
//   its time.
// - **A todo:** a time change moves its due day and time. A delete never
//   completes it: an upcoming todo's event comes back at the next push.
// - **A new event without our uid** (made in Google): a new appointment with
//   Google's summary as its title, when it starts inside the Google horizon
//   (90 days back to 365 ahead; 90 ahead for an instance of a Google repeat,
//   so one daily event can't flood the timeline). The next push tags it, at
//   the member's share level (generic by default).
// - **An Easy helper** (`entryRules`): their new event and a time change to an
//   event they created are taken as a writer's are. Never a delete (it
//   cancels) or a visit's detach (its series), which only writers set.
// - **What the member's role can't do** (a viewer's edit): `overwrite`, and
//   the next push puts our version back (a viewer's new event is removed).
//   A todo's due day is its writers' (`isTodoWriter`): an easy role only
//   ticks its own.

/** What a pull knows of a pushed event (a `google_event_link`). */
export type PullLink = { itemUid: string; googleEventId: string; etag: string | null };

export type EntryTimePatch = {
  occurredAt: string;
  allDay: boolean;
  /** Appointments only: the end, or null when all-day. */
  endsAt?: string | null;
  /** A series visit changed on its own ("Only this visit"). */
  seriesDetached?: true;
};

export type GoogleChangeAction =
  | {
      type: "ignore";
      reason: "echo" | "unchanged" | "gone" | "alreadyCancelled" | "untimed" | "outsideWindow" | "started";
    }
  | { type: "updateEntry"; entryId: string; patch: EntryTimePatch }
  | { type: "cancelEntry"; entryId: string; seriesDetached: boolean }
  | { type: "updateTodo"; todoId: string; dueOn: string; dueTime: string | null }
  | {
      type: "createAppointment";
      googleEventId: string;
      title: string;
      occurredAt: string;
      endsAt: string | null;
      allDay: boolean;
      timeZone: string;
    }
  | { type: "overwrite"; reason: "role" | "pastVisit" | "todoDelete" };

/** The title a Google-made event takes when it has none. */
export const UNTITLED_APPOINTMENT = "Event";
const TITLE_LIMIT = 200;

/** A time from Google as an instant (ms), or an all-day event's day. */
const startOf = (time: GoogleEventTime) =>
  "date" in time ? { day: time.date } : { at: new Date(time.dateTime).getTime() };

const validTime = (time: GoogleEventTime | null): time is GoogleEventTime => {
  if (!time) return false;
  if ("date" in time) return /^\d{4}-\d{2}-\d{2}$/.test(time.date);
  return Number.isFinite(new Date(time.dateTime).getTime());
};

const iso = (ms: number) => new Date(ms).toISOString();
const ms = (value: string) => new Date(value).getTime();

/** Whether the event's times are the item's (reminders and todos have no real end, so only the start counts). */
const sameTimes = (item: CalendarItem, start: GoogleEventTime, end: GoogleEventTime | null) => {
  const s = startOf(start);
  if (item.allDay !== "day" in s) return false;
  if ("day" in s) return s.day === item.start;
  if (s.at !== ms(item.start)) return false;
  if (item.kind !== "appointment" || !end || "date" in end) return true;
  return ms(end.dateTime) === ms(item.end);
};

/** An entry's new times from Google's, read in the entry's own zone. */
const entryPatch = (
  item: CalendarItem,
  start: GoogleEventTime,
  end: GoogleEventTime | null,
): EntryTimePatch => {
  const appointment = item.kind === "appointment";
  const detach = item.series && !item.series.detached ? { seriesDetached: true as const } : {};
  if ("date" in start)
    return {
      occurredAt: iso(dayStart(start.date, item.timeZone)),
      allDay: true,
      ...(appointment && { endsAt: null }),
      ...detach,
    };
  const at = ms(start.dateTime);
  const until = end && "dateTime" in end ? ms(end.dateTime) : null;
  return {
    occurredAt: iso(at),
    allDay: false,
    // An end at or before the start isn't one (Google allows a zero-length event).
    ...(appointment && { endsAt: until !== null && until > at ? iso(until) : null }),
    ...detach,
  };
};

/** Whether an item has begun by `now` (an all-day one from the start of its day). */
const started = (item: CalendarItem, now: Date) =>
  (item.allDay ? dayStart(item.start, item.timeZone) : ms(item.start)) <= now.getTime();

/** A Google-made event as a new appointment, in the recipient's zone. */
const newAppointment = (
  change: GoogleEvent,
  start: GoogleEventTime,
  end: GoogleEventTime | null,
  timeZone: string,
): GoogleChangeAction => {
  const title = change.summary?.trim().slice(0, TITLE_LIMIT) || UNTITLED_APPOINTMENT;
  if ("date" in start)
    return {
      type: "createAppointment",
      googleEventId: change.id,
      title,
      occurredAt: iso(dayStart(start.date, timeZone)),
      endsAt: null,
      allDay: true,
      timeZone,
    };
  const at = ms(start.dateTime);
  const until = end && "dateTime" in end ? ms(end.dateTime) : null;
  return {
    type: "createAppointment",
    googleEventId: change.id,
    title,
    occurredAt: iso(at),
    endsAt: until !== null && until > at ? iso(until) : null,
    allDay: false,
    timeZone,
  };
};

/** Whether a Google-made event starts inside the horizon: `googleWindow`, or `calendarWindow` for a repeat's instance. */
const inHorizon = (start: GoogleEventTime, recurring: boolean, timeZone: string, now: Date) => {
  const { from, to } = recurring ? calendarWindow(now) : googleWindow(now);
  const at = "date" in start ? dayStart(start.date, timeZone) : ms(start.dateTime);
  return at >= from.getTime() && at < to.getTime();
};

/** What the rules need of who changed an item: their role, and whether they created the entry. */
type Actor = { role: GroupRoleName; userId: string | null; createdBy: string | null };

/** Whether they may cancel an event: cancelling is a field only writers set. */
const mayCancel = ({ role }: Actor, now: Date) =>
  canLogEntry(role, "event", { cancelledAt: now.toISOString() });

/**
 * Whether they may move an item: a todo its writers, an event whoever may
 * edit it. Moving a visit that isn't detached takes it off its series, so it
 * counts as writing its series, which only writers do.
 */
const mayMove = ({ role, userId, createdBy }: Actor, item: CalendarItem) => {
  if (item.kind === "todo") return isTodoWriter(role);
  const detaches = item.series && !item.series.detached;
  return (
    canChangeEntry({ role, userId, entry: { createdBy } }) &&
    canLogEntry(role, "event", detaches ? { seriesId: item.series!.id } : {})
  );
};

/**
 * What one changed Google event means. `link` is what we pushed for it (by
 * Google's event id), `item` the Caretook item that link (or the event's
 * uid) names, as it is now in the Google horizon (null when deleted, done or out of
 * it), `role` the connecting member's in the group and `userId` their id,
 * `createdBy` who created the item's entry (left out: not them), `timeZone`
 * the care recipient's (a new event's zone).
 */
export const interpretGoogleChange = ({
  change,
  link,
  item,
  role,
  userId = null,
  createdBy = null,
  now,
  timeZone,
}: {
  change: GoogleEvent;
  link: PullLink | null;
  item: CalendarItem | null;
  role: GroupRoleName;
  userId?: string | null;
  createdBy?: string | null;
  now: Date;
  timeZone: string;
}): GoogleChangeAction => {
  const actor: Actor = { role, userId, createdBy };
  const deleted = change.status === "cancelled";

  if (!link) {
    // Ours, but not this connection's (or a link since removed): nothing to do.
    if (change.privateProperties[UID_PROPERTY]) return { type: "ignore", reason: "gone" };
    // Made in Google, then deleted before we saw it.
    if (deleted) return { type: "ignore", reason: "gone" };
    if (!validTime(change.start)) return { type: "ignore", reason: "untimed" };
    if (!inHorizon(change.start, change.recurring, timeZone, now))
      return { type: "ignore", reason: "outsideWindow" };
    if (!canLogEntry(role, "event")) return { type: "overwrite", reason: "role" };
    return newAppointment(change, change.start, change.end, timeZone);
  }

  if (link.etag && change.etag === link.etag) return { type: "ignore", reason: "echo" };
  // The item is gone from Caretook (deleted, done, out of the window): the push removes the event.
  if (!item) return { type: "ignore", reason: "gone" };

  const { id } = item.source;
  if (deleted) {
    if (started(item, now)) return { type: "ignore", reason: "started" };
    if (item.kind === "todo") return { type: "overwrite", reason: "todoDelete" };
    if (!mayCancel(actor, now)) return { type: "overwrite", reason: "role" };
    if (item.status === "cancelled") return { type: "ignore", reason: "alreadyCancelled" };
    return { type: "cancelEntry", entryId: id, seriesDetached: !!item.series && !item.series.detached };
  }

  if (!validTime(change.start)) return { type: "ignore", reason: "untimed" };
  const end = validTime(change.end) ? change.end : null;
  if (sameTimes(item, change.start, end)) return { type: "ignore", reason: "unchanged" };
  if (!mayMove(actor, item)) return { type: "overwrite", reason: "role" };
  if (item.series && started(item, now)) return { type: "overwrite", reason: "pastVisit" };

  if (item.kind === "todo") {
    const start = change.start;
    if ("date" in start) return { type: "updateTodo", todoId: id, dueOn: start.date, dueTime: null };
    return {
      type: "updateTodo",
      todoId: id,
      dueOn: localDate(start.dateTime, item.timeZone),
      dueTime: localTime(start.dateTime, item.timeZone).slice(0, 5),
    };
  }
  return { type: "updateEntry", entryId: id, patch: entryPatch(item, change.start, end) };
};
