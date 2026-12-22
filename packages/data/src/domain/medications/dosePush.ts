import type { DueDoses } from "../../db/schema/medications/dueDoses";
import type { Words } from "../../i18n/words";
import type { ReminderPushText } from "../calendars/calendarText";

import { calendar } from "../../i18n/en/calendar";
import { ENGLISH } from "../../i18n/words";
import { pushClock } from "../calendars/calendarText";

// Which dose pings are due at a moment, and their words. One ping per moment
// a scheduled dose falls at, however many medications are given then: `due`
// from its time, `unmarked` an hour later while any of them has no answer.
// Read from the same slots as Today (`dueDoses`), so as-needed and unknown
// medications, which have none, ping nobody.

/** `due`: doses are due now. `unmarked`: an hour on, one still isn't marked. */
export const DOSE_PUSH_KINDS = ["due", "unmarked"] as const;
export type DosePushKind = (typeof DOSE_PUSH_KINDS)[number];

const MINUTE = 60_000;

/**
 * How long after its time an unanswered dose is overdue on Today (`dueDoses`),
 * and so when `unmarked` takes over from `due`, in minutes.
 */
export const DOSE_OVERDUE_AFTER_MINUTES = 60;
/** A `due` ping is made at most this late, after a cron that missed its minute. */
const DUE_FOR_MINUTES = 30;
/** An `unmarked` ping is made, and worth delivering, until this long after the dose's time. */
const UNMARKED_UNTIL_MINUTES = 180;

/** From when each kind is made, until when, and when it's no use any more: minutes after the dose's time. */
const WINDOWS: Record<DosePushKind, { from: number; until: number; expires: number }> = {
  // Its words are wrong once `unmarked` takes over.
  due: { from: 0, until: DUE_FOR_MINUTES, expires: DOSE_OVERDUE_AFTER_MINUTES },
  unmarked: {
    from: DOSE_OVERDUE_AFTER_MINUTES,
    until: UNMARKED_UNTIL_MINUTES,
    expires: UNMARKED_UNTIL_MINUTES,
  },
};

export type DosePushSend = {
  kind: DosePushKind;
  /** The moment the doses fall (ISO 8601). */
  at: string;
  /** ISO 8601: a ping not delivered by then is dropped. */
  expiresAt: string;
};

/** The moments (ISO 8601) with a dose somebody may be pinged for: unanswered, and still waited for. */
const openMoments = (due: Pick<DueDoses, "matched">) =>
  new Set(due.matched.filter((slot) => !slot.dose && !slot.ended && !slot.beforeSet).map((slot) => slot.at));

/**
 * The pings due at `now`, by moment. Every slot the core matched is read, not
 * only today's: 11:30 PM's `unmarked` is due after midnight, and an hourly
 * dose's once the next has come. A slot whose rule a change ended (`ended`)
 * isn't waited for, and one due before its rule was set or its medication
 * added (`beforeSet`) is no news, so neither pings anybody. The same moment is planned at every
 * run in its window: the ping's key (`dosePushKey`) makes it one.
 */
export const planDosePushes = (due: Pick<DueDoses, "matched">, now: Date): DosePushSend[] => {
  return [...openMoments(due)].sort().flatMap((at) => {
    const atMs = Date.parse(at);
    const minutes = (now.getTime() - atMs) / MINUTE;
    return DOSE_PUSH_KINDS.filter(
      (kind) => minutes >= WINDOWS[kind].from && minutes < WINDOWS[kind].until,
    ).map((kind) => ({ kind, at, expiresAt: new Date(atMs + WINDOWS[kind].expires * MINUTE).toISOString() }));
  });
};

/**
 * What a dose ping says on a lock screen: "Due at 8:00 AM", "Not marked yet:
 * 8:00 AM", the time in `timeZone`. Never a medication, a name or that it's a
 * dose: anyone near the phone can read it, and Apple's and Google's push
 * services carry it.
 */
export const dosePushText = (
  { kind, at }: Pick<DosePushSend, "kind" | "at">,
  timeZone: string,
  words: Words = ENGLISH,
): ReminderPushText => {
  const t = words.of(calendar);
  return { title: t("push.title"), body: t(`push.dose.${kind}`, { time: pushClock(at, timeZone, words) }) };
};

/**
 * How the keys of a group's dose pings start, to match queued ones with LIKE:
 * every member's with no `userId`, both kinds with no `kind`.
 */
export const dosePushKeyStart = ({
  groupId,
  userId = "%",
  kind,
}: {
  groupId: string;
  userId?: string;
  kind?: DosePushKind;
}) => `dose:${userId}:${groupId}:${kind ? `${kind}:` : ""}`;

/** A ping's idempotency key; the settings and the group's deletion stop queued ones by its start. */
export const dosePushKey = ({
  at,
  ...whose
}: Pick<DosePushSend, "kind" | "at"> & { userId: string; groupId: string }) =>
  `${dosePushKeyStart(whose)}${at}`;

/** What a dose ping's key names, or null when it isn't one. */
export const readDosePushKey = (key: string) => {
  const [start, userId, groupId, kind, ...at] = key.split(":");
  const known = DOSE_PUSH_KINDS.find((k) => k === kind);
  return start === "dose" && userId && groupId && known && at.length
    ? { userId, groupId, kind: known, at: at.join(":") }
    : null;
};

/** Whether a dose at the moment `at` (a ping's) is still open, as `due` has it. */
export const isDosePushOpen = (due: Pick<DueDoses, "matched">, at: string) => openMoments(due).has(at);
