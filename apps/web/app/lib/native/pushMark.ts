import { readItem, writeItem } from "../auth/storedItem";

// This device's event reminders, as they were last left: a mark in
// localStorage naming whose they are, never the token or address. It lets the
// app register again when Apple or Google changes the token, and say the switch
// is on when the token can't be read. `paused`: their sign-in lapsed, and their
// next one here turns them on again (the app's `keepPushToken`, a browser's
// `resumeBrowserReminders`). A sign-out takes the mark with it (`endPushMark`).

const KEY = "caretook:push-reminders";

/** `owner` null: a mark from a build that didn't name one, which is never paused. */
export type PushMark = { state: "on" | "paused"; owner: string | null };

/** This device's mark, or null for none. */
export const readPushMark = (): PushMark | null => {
  const [state, owner] = (readItem(KEY) ?? "").split(":");
  return state === "on" || state === "paused" ? { state, owner: owner || null } : null;
};

/** Are reminders on here (paused isn't on)? */
export const pushMarked = () => readPushMark()?.state === "on";

/** Mark `userId`'s reminders on, or drop the mark. */
export const markPush = (on: boolean, userId: string) => writeItem(KEY, on ? `on:${userId}` : null);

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
