import { readItem, writeItem } from "./storedItem";

// The two marks pendingSignOut.ts works from, apart from it: the session check
// reads and writes them on every page, and loads the rest only when it's owed.

export const PENDING_KEY = "caretook:sign-out-pending";
const SESSION_ID_KEY = "caretook:session-id";

/** Record the id of the session a check just confirmed; `null` forgets it (with the cached user). */
export const rememberSessionId = (id: string | null) => writeItem(SESSION_ID_KEY, id);

/** The id of the session last confirmed on this device, or null. Read it before the wipe forgets it. */
export const confirmedSessionId = (): string | null => readItem(SESSION_ID_KEY);

/** Whether a sign-out is still owed to the server. */
export const signOutPending = (): boolean => readItem(PENDING_KEY) !== null;
