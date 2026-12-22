import { confirmedSessionId } from "../auth/signOutMarks";
import { readItem, writeItem } from "../auth/storedItem";

// This device's event reminders, as they were last left: a mark in
// localStorage naming whose they are, never the token or address. It lets the
// app register again when Apple or Google changes the token, and say the switch
// is on when the token can't be read. `paused`: their sign-in lapsed, and their
// next one here turns them on again (the app's `keepPushToken`, a browser's
// `resumeBrowserReminders`). A sign-out takes the mark with it (`endPushMark`).

const KEY = "caretook:push-reminders";

/**
 * `owner` null: a mark from a build that didn't name one, which is never paused.
 * `session`: the sign-in a browser's reminders were last saved under, if known
 * (the app saves its own at every start, whatever the sign-in).
 */
export type PushMark = { state: "on" | "paused"; owner: string | null; session?: string };

/** This device's mark, or null for none. */
export const readPushMark = (): PushMark | null => {
  const [state, owner, session] = (readItem(KEY) ?? "").split(":");
  return state === "on" || state === "paused"
    ? { state, owner: owner || null, ...(session && { session }) }
    : null;
};

/** Are reminders on here (paused isn't on)? */
export const pushMarked = () => readPushMark()?.state === "on";

/** Mark `userId`'s reminders on (saved under `session`, when known), or drop the mark. */
export const markPush = (on: boolean, userId: string, session?: string | null) =>
  writeItem(KEY, on ? `on:${userId}${session ? `:${session}` : ""}` : null);

/**
 * Has a browser's mark to be settled for `userId`, signed in now? Paused, saved
 * under a sign-in that isn't this one (the server's copy goes with its own,
 * whether or not /app saw it end), or someone else's.
 */
export const pushMarkDue = (userId: string): boolean => {
  const mark = readPushMark();
  if (!mark) return false;
  return mark.owner !== userId || mark.state === "paused" || (mark.session ?? null) !== confirmedSessionId();
};

/** Drop the mark, whosever it is. */
export const dropPushMark = () => writeItem(KEY, null);

/** Whose reminders outlast the end of this device's (`endPushMark`), if anyone's. */
export type PushSpared =
  /** Their sign-in lapsed: their reminders are paused until they sign in here again. */
  | { pauseFor: string }
  /** The file's opener, or a kept copy's owner: their reminders stay as they are, on or paused. */
  | { keepFor: string };

/**
 * End the reminders marked here (sign-out, a lapsed sign-in, another
 * person's), all but what `spared` says. Returns whether anything ended or
 * was paused.
 */
export const endPushMark = (spared?: PushSpared): boolean => {
  const mark = readPushMark();
  if (!mark) return false;
  if (spared && "keepFor" in spared && mark.owner === spared.keepFor) return false;
  const pauses = spared && "pauseFor" in spared && mark.owner === spared.pauseFor;
  writeItem(KEY, pauses ? `paused:${spared.pauseFor}` : null);
  return true;
};
