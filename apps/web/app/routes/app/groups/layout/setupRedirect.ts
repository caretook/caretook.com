import type { GroupContext } from "~/lib/app-shell/group";
import type { SyncDb } from "~/lib/sync";

import { isGroupRoleName, isOwnerRole } from "@caretook/data/permissions";

import { appUrls } from "~/lib/app-shell/appUrls";
import { welcomeRedirect } from "~/lib/app-shell/gettingStarted";
import { readSetupFacts } from "~/lib/app-shell/gettingStarted.sync";
import {
  firstUnfinishedStep,
  inInstalledApp,
  setsUpGroup,
  setupOpened,
  setupOpenedHere,
  setupRedirectStep,
} from "~/lib/app-shell/groupSetup";
import { cachedSettings, loadSettings, settingsKnown } from "~/lib/app-shell/me";
import { onSetupPage } from "~/lib/app-shell/setupNudges";
import { inSetupWindow } from "~/lib/app-shell/setupWindow";
import { onDemo } from "~/lib/marketing/noindex";

// A member's first open of a group: its setup pages for the person who sets
// it up (B-670), the welcome page for anyone else who joined within the
// window (B-1292). The group layout's middleware asks this on every page load
// under the group. The rules are `setupRedirectStep`'s and `welcomeRedirect`'s
// (pure); this reads what they need from the device: the group's synced
// facts, and the account's cached settings. Both destinations store `opened`
// on open, so the redirect happens once per group, on whichever device; the
// installed app sends the setter once more when only the web has opened it
// (`openedInApp`, B-3985).
//
// Cheap for everyone else: nothing is read once the account has opened or
// dismissed the group's, and a member past the window is asked about once per
// page (an owner each time: they may come to set the group up). Only the
// person who sets it up, with the flow unfinished, and a member within the
// window wait for settings this device doesn't know yet (`loadSettings`: a
// new device's first answer, at most `NETWORK_ANSWER_MS`; offline it gives up
// at once and opens the page as asked). Unknown settings never redirect
// (`settingsKnown`: the server's copy is in the cache).
//
// Never on the demo: a visitor chooses a group and sees its timeline (B-3038).

/**
 * The groups this page has already redirected for, per user: when storage
 * refuses writes, `opened` never reaches the cache, and Later or Next would
 * bring the redirect back on every navigation.
 */
const redirected = new Set<string>();
/** The groups whose welcome this page knows is past its window, per user. */
const notDue = new Set<string>();

/** Forget this page's redirects (tests, which start each one afresh). */
export const forgetSetupRedirects = () => {
  redirected.clear();
  notDue.clear();
};

/** Where this page load should go instead, or null to open it as asked. */
export const setupRedirect = async ({
  request,
  db,
  group,
}: {
  request: Request;
  db: SyncDb;
  group: GroupContext;
}): Promise<string | null> => {
  if (onDemo()) return null;
  const { id: groupId, userId, role } = group;
  const key = `${userId}:${groupId}`;
  if (request.method !== "GET" || !isGroupRoleName(role) || redirected.has(key)) return null;
  if (notDue.has(key) && !isOwnerRole(role)) return null;
  if (onSetupPage(new URL(request.url).pathname, groupId)) return null;
  const cached = cachedSettings(userId);
  const inApp = inInstalledApp();
  if (setupOpenedHere(cached.groupSetup, groupId, inApp) || cached.setupDismissed.includes(groupId))
    return null;
  // Opened on the web alone, only an owner may still be due it, in the app.
  const openedOnWeb = setupOpened(cached.groupSetup, groupId);
  if (openedOnWeb && !isOwnerRole(role)) return null;

  const { setup: facts, joinedAt } = await readSetupFacts(db, groupId, userId);
  const setsUp = setsUpGroup({ userId, role, facts });
  if (setsUp && firstUnfinishedStep(facts) === null) return null;
  if ((!setsUp || openedOnWeb) && !inSetupWindow(joinedAt, Date.now())) {
    if (joinedAt) notDue.add(key);
    return null;
  }
  // Known settings are the cached copy (pending changes on top), read again:
  // the /app middleware's early fetch may have landed during the read above
  // (B-1010). Otherwise the loaders' path, which sends what's pending first: a
  // new device waits for the server's first answer, which may say the group
  // was opened elsewhere.
  const settings = settingsKnown(userId) ? cachedSettings(userId) : await loadSettings(request, userId);
  const account = { settingsKnown: settingsKnown(userId), settings, joinedAt, now: Date.now() };
  const step = setupRedirectStep({ groupId, userId, role, facts, inApp, ...account });
  const welcome = welcomeRedirect({ groupId, role, setsUp, ...account });
  if (!step && !welcome) return null;
  redirected.add(key);
  return step ? appUrls.setup(groupId, step) : appUrls.welcome(groupId);
};
