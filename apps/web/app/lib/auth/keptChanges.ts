// A person's own unsent settings, avatar and calendar changes, kept on the
// device after the server ended their session with nothing waiting to upload
// (with changes waiting, the whole copy is kept instead: keptCopy.ts). The rest
// of the device is wiped. They wait for the same person: their next sign-in
// spares them from the wipe and sends them as usual, anyone else's deletes
// them, and so does the limit (`expireKeptCopy`) or a sign-out. A mark says
// since when. Light: the sign-in page imports it.

/** The prefixes in me.ts, myAvatar.ts and calendarSettings.ts: `<userId>`, or `<userId>:<groupId>` for a calendar's. */
const PENDING_PREFIXES = [
  "caretook:settings-pending:",
  "caretook:avatar-pending:",
  "caretook:calendar-pending:",
];

const MARK_KEY = "caretook:pending-kept";

/** Whole ids only: one id that starts another's isn't its owner. */
const isOf = (key: string, userId: string) =>
  PENDING_PREFIXES.some((prefix) => key === prefix + userId || key.startsWith(`${prefix}${userId}:`));

/** The unsent changes on the device: `of` one person, or everyone's. Throws where storage does. */
const pendingKeys = (of?: string) =>
  Object.keys(localStorage).filter((key) =>
    of === undefined ? PENDING_PREFIXES.some((prefix) => key.startsWith(prefix)) : isOf(key, of),
  );

/** The unsent changes with their values: `of` one person, or everyone's. */
export const pendingEntries = (of?: string): [string, string][] => {
  try {
    return pendingKeys(of).map((key) => [key, localStorage.getItem(key) ?? ""]);
  } catch {
    return [];
  }
};

/** Since when changes are kept (ms; NaN if unreadable), or null with none kept. */
export const readChangesKept = (): number | null => {
  try {
    const raw = localStorage.getItem(MARK_KEY);
    return raw === null ? null : Number(raw);
  } catch {
    return null;
  }
};

export const clearChangesKept = () => {
  try {
    localStorage.removeItem(MARK_KEY);
  } catch {
    // Without storage nothing is kept.
  }
};

/**
 * Mark the person's unsent changes as kept now (an earlier mark stands: the
 * clock doesn't restart). False when they have none, or storage can't keep the mark.
 */
export const markChangesKept = (userId: string): boolean => {
  try {
    if (pendingKeys(userId).length === 0) return false;
    if (localStorage.getItem(MARK_KEY) === null) localStorage.setItem(MARK_KEY, String(Date.now()));
    return true;
  } catch {
    return false;
  }
};

/** Delete everyone's unsent changes but `userId`'s (null: everyone's); the mark goes when none are left. */
export const dropKeptChanges = (userId: string | null) => {
  try {
    const keys = pendingKeys();
    const others = keys.filter((key) => userId === null || !isOf(key, userId));
    for (const key of others) localStorage.removeItem(key);
    if (others.length === keys.length) localStorage.removeItem(MARK_KEY);
  } catch {
    // Storage unavailable: nothing is kept.
  }
};
