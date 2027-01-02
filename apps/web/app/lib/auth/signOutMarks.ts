import { readItem, writeItem } from "./storedItem";

// The two marks pendingSignOut.ts works from, apart from it: the session check
// reads and writes them on every page, and loads the rest only when it's owed.

export const PENDING_KEY = "caretook:sign-out-pending";
const SESSION_ID_KEY = "caretook:session-id";

/** Record the id of the session a check just confirmed; `null` forgets it (with the cached user). */
export const rememberSessionId = (id: string | null) => writeItem(SESSION_ID_KEY, id);

/** The id of the session last confirmed on this device, or null. Read it before the wipe forgets it. */
export const confirmedSessionId = (): string | null => readItem(SESSION_ID_KEY);

/** Whether a sign-out is still owed: to the server, or the device's wipe. */
export const signOutPending = (): boolean => readItem(PENDING_KEY) !== null;

/**
 * A sign-out owed: the session and the user (each null when unknown); whose copy the device held as it began, which may
 * be another person's; whether the device is still to be wiped, and whether the server has heard already.
 */
export type OwedSignOut = {
  sessionId: string | null;
  userId: string | null;
  owner?: string | null;
  wipe?: boolean;
  told?: boolean;
};

const named = (id: unknown) => (typeof id === "string" && id !== "" ? id : null);

const parsed = (raw: string) => {
  try {
    return JSON.parse(raw) as Record<string, unknown> | null;
  } catch {
    // It names nobody.
    return null;
  }
};

/** The sign-out owed (its marker may name neither), or null for none. */
export const owedSignOut = (): OwedSignOut | null => {
  const raw = readItem(PENDING_KEY);
  if (raw === null) return null;
  const marker = parsed(raw);
  return {
    sessionId: named(marker?.session),
    userId: named(marker?.user),
    owner: named(marker?.owner),
    wipe: marker?.wipe === true,
    told: marker?.told === true,
  };
};

/** Leave the marker; `null` removes it. */
export const writeOwed = (owed: OwedSignOut | null) => {
  if (!owed) return writeItem(PENDING_KEY, null);
  const { sessionId: session, userId: user, owner, wipe, told } = owed;
  // The last three matter only to a wipe.
  const left = wipe && { wipe, owner, ...(told && { told }) };
  writeItem(PENDING_KEY, JSON.stringify({ at: Date.now(), session, user, ...left }));
};
