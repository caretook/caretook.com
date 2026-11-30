import { dropKeptChanges, readChangesKept } from "./keptChanges";
import { keptCopyExpired, localCopyFate } from "./localCopyRules";

// A local copy kept for its owner after the server ended their session with
// changes still waiting to upload (B-290). The copy
// stays closed behind sign-in: the same person's next sign-in reopens it and
// uploads (`open` in lib/sync/client.ts clears the mark), anyone else's wipes
// it first, and past `KEPT_COPY_LIMIT_MS` the next app start wipes it
// (`expireKeptCopy`, from the /app session check and the sign-in page).

const KEPT_KEY = "caretook:sync-kept";

/** Whether a kept copy is on the device, and since when (ms; NaN if unreadable). */
export const readKept = (): number | null => {
  try {
    const raw = localStorage.getItem(KEPT_KEY);
    return raw === null ? null : Number(raw);
  } catch {
    return null;
  }
};

/** Mark the local copy as kept now; `null` removes the mark. */
export const writeKept = (at: number | null) => {
  try {
    if (at === null) localStorage.removeItem(KEPT_KEY);
    else localStorage.setItem(KEPT_KEY, String(at));
  } catch {
    // Without storage no copy is ever kept (the session's end wipes it).
  }
};

/** The session's cached user and the database's owner, from session.ts and sync/client.ts (too heavy to import here). */
const USER_KEY = "caretook:session-user";
const OWNER_KEY = "caretook:sync-owner";

/**
 * Delete settings changes kept without a copy (keptChanges.ts) past the same
 * limit, but never a signed-in user's: they came back for theirs, and may have
 * changed them since. Changes with no mark, on a device with no user, owner or
 * kept copy (a page still open after the wipe wrote them), go at once: nothing
 * says how long they've waited.
 */
const expireKeptChanges = (now: number) => {
  try {
    const keptAt = readChangesKept();
    const user = localStorage.getItem(USER_KEY);
    if (keptAt === null) {
      if (user === null && readKept() === null && localStorage.getItem(OWNER_KEY) === null)
        dropKeptChanges(null);
      return;
    }
    if (!keptCopyExpired(keptAt, now)) return;
    const id = user === null ? null : (JSON.parse(user) as { id?: unknown } | null)?.id;
    dropKeptChanges(typeof id === "string" ? id : null);
  } catch {
    // Storage unavailable: nothing is kept.
  }
};

/**
 * Wipe a kept copy that has waited past its limit (the whole device, as
 * sign-out does), and first the settings changes kept without one. Resolves
 * whether it wiped the copy. Nothing kept: nothing to do.
 */
export const expireKeptCopy = async (now: number = Date.now()): Promise<boolean> => {
  expireKeptChanges(now);
  const keptAt = readKept();
  if (keptAt === null) return false;
  if (localCopyFate({ reason: "keptCopy", waiting: 0, keptAt, now }) === "keep") return false;
  // Loaded only when needed: the sign-in page calls this.
  const { wipeDevice } = await import("./session");
  await wipeDevice();
  writeKept(null);
  return true;
};
