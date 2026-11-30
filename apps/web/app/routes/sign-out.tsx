import type { Route } from "./+types/sign-out";

import { redirect } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { formString } from "~/lib/core/form";
import { safeRedirect } from "~/lib/core/redirect";
import { confirmedSessionId, signOutOnServer } from "~/lib/auth/pendingSignOut";
import { cachedSessionUser, wipeDevice } from "~/lib/auth/session";
import { sessionChanged } from "~/lib/auth/sessionEpoch";
import { readItem } from "~/lib/auth/storedItem";
import { syncUserId } from "~/lib/sync";

/**
 * Whose sign-out it is: the user the page that posted it names, else whose
 * copy this tab has open (the account menu). A page outside /app, which says
 * where to go next, shows the cookie's account rather than the tab's: null.
 */
const signingOut = (form: FormData) =>
  formString(form, "userId") || (form.has("redirectTo") ? null : syncUserId());

/** The database's owner, from lib/sync/ownCopy.ts (importing it would split the app shell's chunks). */
const OWNER_KEY = "caretook:sync-owner";

/** Someone else has signed in on this device since: its copy, or its cached user, is theirs (unknown isn't). */
const isOthersDevice = (userId: string) =>
  [readItem(OWNER_KEY), cachedSessionUser()?.id].some((id) => (id ?? userId) !== userId);

// POST-only (a GET link could be triggered by any page). Shared by web + native.
// An optional `redirectTo` (a same-site path) is where to go next, e.g. back to
// an invite that's for another account; by default, sign-in.
export async function clientAction({ request }: Route.ClientActionArgs) {
  const form = await request.formData().catch(() => new FormData());
  const next = safeRedirect(formString(form, "redirectTo"), "/sign-in");
  const userId = signingOut(form);
  // A stale tab's: nothing on the device is this person's any more (the other
  // one's open wipes what was), and the session isn't theirs to end.
  // Home's session check asks the server and loads the page afresh.
  if (userId && isOthersDevice(userId)) {
    sessionChanged();
    throw redirect(appUrls.home());
  }
  // Wipe the device's copy of the care data first: it may be a shared device.
  // Changes not uploaded yet are lost: the account menu asks first when any wait (B-290).
  // The session's id is read first: the wipe forgets it.
  const sessionId = confirmedSessionId();
  await wipeDevice();
  // Offline, the server's half is left pending (for this session) and
  // finished the next time the app reaches it, before any session check
  // (lib/auth/pendingSignOut). Named, so a cookie already someone else's stays.
  await signOutOnServer(sessionId, userId || null);
  throw redirect(next);
}

export function clientLoader() {
  throw redirect(appUrls.home());
}

export default function SignOut() {
  return null;
}
