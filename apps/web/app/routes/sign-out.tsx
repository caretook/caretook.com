import type { Route } from "./+types/sign-out";

import { redirect } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { formString } from "~/lib/core/form";
import { safeRedirect } from "~/lib/core/redirect";
import { endPushOnDevice } from "~/lib/admin/pushDevice";
import { pendingEntries, readChangesKept } from "~/lib/auth/keptChanges";
import { inTurn } from "~/lib/auth/deviceTurn";
import { confirmedSessionId, cookieSession, oweSignOut, signOutOnServer } from "~/lib/auth/pendingSignOut";
import { cachedSessionUser, forgetOnly, signedInSince, wipeDevice } from "~/lib/auth/session";
import { sessionChanged } from "~/lib/auth/sessionEpoch";
import { tellSignedOut } from "~/lib/auth/signedOutTabs";
import { readItem } from "~/lib/auth/storedItem";
import { syncUserId } from "~/lib/sync";

/**
 * Whose sign-out it is: the user the page that posted it names, else whose
 * copy this tab has open. A page outside /app, which says
 * where to go next, shows the cookie's account rather than the tab's: it
 * names that user, and one that doesn't is nobody's in particular (null).
 */
const signingOut = (form: FormData) =>
  formString(form, "userId") || (form.has("redirectTo") ? null : syncUserId());

/** The database's owner, from lib/sync/ownCopy.ts (importing it would split the app shell's chunks). */
const OWNER_KEY = "caretook:sync-owner";

/** The unsent changes kept on the device aren't all `userId`'s (here, not in keptChanges.ts: the app shell loads that). */
const keptForOthers = (userId: string) =>
  readChangesKept() !== null && pendingEntries().length > pendingEntries(userId).length;

/**
 * Someone else has signed in on this device since: its copy, or its cached
 * user, is theirs (unknown isn't), or with neither, the unsent changes kept.
 */
const isOthersDevice = (userId: string) => {
  const ids = [readItem(OWNER_KEY), cachedSessionUser()?.id].filter((id) => id != null);
  return ids.length > 0 ? ids.some((id) => id !== userId) : keptForOthers(userId);
};

/**
 * A page outside /app may show someone whose copy this device never had (a
 * link's sign-in, over another person's copy), so there the copy alone doesn't
 * make the tab stale: the live session does. No answer counts as stale.
 */
const isSignedIn = async (userId: string) => {
  const session = await cookieSession();
  return session !== "unknown" && session.userId === userId;
};

/** The sign-out, in its turn; resolves where to go next. `hadSession` is the device's session when it was asked for. */
const signOutOf = async (form: FormData, userId: string | null, hadSession: string | null) => {
  const next = safeRedirect(formString(form, "redirectTo"), "/sign-in");
  // A stale tab's: nothing on the device is this person's any more (the other
  // one's open wipes what was), and the session isn't theirs to end.
  // Home's session check asks the server and loads the page afresh; a page
  // outside /app says itself who is signed in now.
  const outside = form.has("redirectTo");
  const since = signedInSince(userId);
  if (userId && isOthersDevice(userId)) {
    const theirs = outside && (await isSignedIn(userId));
    // Answered for a person whose place someone has taken since.
    const taken = since() !== null;
    if (!theirs || taken) {
      if (taken) forgetOnly(userId);
      sessionChanged();
      return outside ? next : appUrls.home();
    }
  }
  // Wipe the device's copy of the care data first: it may be a shared device.
  // Changes not uploaded yet are lost: each Sign out asks first when any wait, the app's (`useSignOut`, B-290)
  // and the pages' outside /app (`SignOutForm`).
  // The session's id is read first: the wipe forgets it (another tab's too, while this one waited).
  const sessionId = confirmedSessionId() ?? hadSession;
  // Owed from here on: the wipe may take seconds, and the app may be quit in them. Nothing the wipe forgets.
  const notOwed = oweSignOut(sessionId, userId || null);
  // The browser's notifications end here, not in the wipe's forget list: that runs
  // when a sign-in lapses too, which keeps a staff browser's on. A phone's
  // (`endNativePush`) are in the list: a lapse pauses them, a sign-out ends them.
  // A passkey sign-in on its way in another tab ends now, and one begun meanwhile once the server has heard.
  tellSignedOut(userId);
  const [wiped] = await Promise.all([wipeDevice(since), endPushOnDevice()]);
  // Naming nobody, the call (or its marker, later) would end whatever session
  // the cookie holds: by now that of the person who signed in meanwhile.
  if (!userId && since() !== null) {
    notOwed();
    return next;
  }
  // Offline, or with no answer in time, the server's half is left pending (for this session) and
  // finished the next time the app reaches it, before any session check
  // (lib/auth/pendingSignOut). Named, so a cookie already someone else's stays.
  // A wipe that failed stays owed too, and is done again before anyone signs in.
  await signOutOnServer(sessionId, userId || null, wiped);
  tellSignedOut(userId);
  return next;
};

// POST-only (a GET link could be triggered by any page). Shared by web + native.
// An optional `redirectTo` (a same-site path) is where to go next, e.g. back to
// an invite that's for another account; by default, sign-in.
export async function clientAction({ request }: Route.ClientActionArgs) {
  const form = await request.formData().catch(() => new FormData());
  const userId = signingOut(form);
  const hadSession = confirmedSessionId();
  // Kept until the server has heard too: another tab of theirs that asks before
  // then would be told they're signed in, and open a copy after the wipe.
  throw redirect(await inTurn(() => signOutOf(form, userId, hadSession)));
}

export function clientLoader() {
  throw redirect(appUrls.home());
}

export default function SignOut() {
  return null;
}
