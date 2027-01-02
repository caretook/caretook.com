import { dropKeptChanges, readChangesKept } from "./keptChanges";
import { keptCopyExpired } from "./localCopyRules";
import { readItem, readTime, writeItem } from "./storedItem";

// A local copy kept for its owner after the server ended their session with
// changes still waiting to upload (B-290). The copy
// stays closed behind sign-in: the same person's next sign-in reopens it and
// uploads (`open` in lib/sync/client.ts clears the mark), anyone else's wipes
// it first, and past `KEPT_COPY_LIMIT_MS` the next app start wipes it
// (`expireKept`, from the /app session check and, through keptCopy.ts, the
// sign-in page). Part of the app's first load: it must never load anything,
// least of all what wipes, which its caller hands in.

const KEPT_KEY = "caretook:sync-kept";

/** Whether a kept copy is on the device, and since when (ms; NaN if unreadable). */
export const readKept = () => readTime(KEPT_KEY);

/**
 * Mark the local copy as kept now; `null` removes the mark. Without storage no
 * copy is ever kept (the session's end wipes it).
 */
export const writeKept = (at: number | null) => writeItem(KEPT_KEY, at === null ? null : String(at));

/** The session's cached user, for session.ts too. */
export const USER_KEY = "caretook:session-user";
/** localStorage: whose data the device's database holds (`open` and `clear` in sync/client.ts write it). */
export const OWNER_KEY = "caretook:sync-owner";

/**
 * The owner while the file is being wiped for someone else: nobody, so a tab
 * of `previous` still open uploads, syncs and writes nothing from here on (a
 * half-wiped file takes no refusal of theirs), and still `previous`'s should
 * the wipe never finish, unsent changes included.
 */
export const leaving = (previous: string) => `leaving:${previous}`;

/** Whose the file is, one still `leaving` its previous owner's; null for nobody, or nobody known. */
export const copyOwner = () => {
  const owner = readItem(OWNER_KEY);
  const mark = leaving("");
  return (owner?.startsWith(mark) ? owner.slice(mark.length) : owner) || null;
};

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
 * Wipe a kept copy that has waited past its limit (the whole device, through
 * session.ts's `wipeKept`, which asks again once it may), and first the settings changes kept without one. Resolves
 * whether it wiped the copy. Nothing kept: nothing to do.
 */
export const expireKept = async (
  wipeKept: (expired: () => boolean) => Promise<boolean>,
  now: number = Date.now(),
): Promise<boolean> => {
  expireKeptChanges(now);
  const expired = () => {
    const keptAt = readKept();
    return keptAt !== null && keptCopyExpired(keptAt, now);
  };
  if (!expired() || !(await wipeKept(expired))) return false;
  writeKept(null);
  return true;
};
