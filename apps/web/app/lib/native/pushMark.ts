import { readItem, writeItem } from "../auth/storedItem";

// This phone's event reminders, as the app last left them: a mark in
// localStorage naming whose they are, never the token. It lets the app register
// again when Apple or Google changes the token, and say the switch is on when
// the token can't be read. `paused`: their sign-in lapsed, and their next one
// on this phone turns them on again (`keepPushToken`). A sign-out takes the
// mark with it (`endNativePush`).

const KEY = "caretook:push-reminders";

/** `owner` null: a mark from a build that didn't name one, which is never paused. */
export type PushMark = { state: "on" | "paused"; owner: string | null };

/** This phone's mark, or null for none. */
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

/** Pause `userId`'s reminders until they sign in here again. */
export const pausePush = (userId: string) => writeItem(KEY, `paused:${userId}`);
