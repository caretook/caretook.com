import type { GroupContext } from "~/lib/app-shell/group";
import type { SyncDb } from "~/lib/sync";

import { isOwnerRole } from "@caretook/data/permissions";

import { currentAppOffer } from "~/lib/app-shell/appOffer";
import { appUrls } from "~/lib/app-shell/appUrls";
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

// The first open of a group by the person who sets it up: its setup pages
// (B-670). Everyone else opens the page they asked for; an invited member's
// first open is the timeline. The group layout's middleware asks this on every
// page load under the group. The rule is `setupRedirectStep`'s (pure); this
// reads what it needs from the device: the group's synced facts, and the
// account's cached settings. The setup pages store `opened` on open, so the
// redirect happens once per group, on whichever device; the installed app
// sends the setter once more when only the web has opened it (`openedInApp`,
// B-3985). On the web the first open is the page that offers the app
// (`setup/app`), which leads on to the first step; in the app it is the first
// unfinished step.
//
// Cheap for everyone else: nothing is read for anyone but an owner, nor once
// the account has opened or dismissed the group's. Only the person who sets
// it up, with the flow unfinished, waits for settings this device doesn't
// know yet (`loadSettings`: a new device's first answer, at most
// `NETWORK_ANSWER_MS`; offline it gives up at once and opens the page as
// asked). Unknown settings never redirect (`settingsKnown`: the server's copy
// is in the cache).
//
// Never on the demo: a visitor chooses a group and sees its timeline (B-3038).

/**
 * The groups this page has already redirected for, per user: when storage
 * refuses writes, `opened` never reaches the cache, and leaving setup would
 * bring the redirect back on every navigation.
 */
const redirected = new Set<string>();

/** Forget this page's redirects (tests, which start each one afresh). */
export const forgetSetupRedirects = () => redirected.clear();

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
  // Only an owner can be the one who sets the group up.
  if (request.method !== "GET" || !isOwnerRole(role) || redirected.has(key)) return null;
  if (onSetupPage(new URL(request.url).pathname, groupId)) return null;
  const cached = cachedSettings(userId);
  const inApp = inInstalledApp();
  if (setupOpenedHere(cached.groupSetup, groupId, inApp) || cached.setupDismissed.includes(groupId))
    return null;

  const { setup: facts, joinedAt } = await readSetupFacts(db, groupId, userId);
  if (!setsUpGroup({ userId, role, facts }) || firstUnfinishedStep(facts) === null) return null;
  // Opened on the web alone: the app asks once more, only within the setup window.
  if (setupOpened(cached.groupSetup, groupId) && !inSetupWindow(joinedAt, Date.now())) return null;
  // Known settings are the cached copy (pending changes on top), read again:
  // the /app middleware's early fetch may have landed during the read above
  // (B-1010). Otherwise the loaders' path, which sends what's pending first: a
  // new device waits for the server's first answer, which may say the group
  // was opened elsewhere.
  const settings = settingsKnown(userId) ? cachedSettings(userId) : await loadSettings(request, userId);
  const account = { settingsKnown: settingsKnown(userId), settings, joinedAt, now: Date.now() };
  const step = setupRedirectStep({ groupId, userId, role, facts, inApp, ...account });
  if (!step) return null;
  redirected.add(key);
  return !inApp && currentAppOffer() ? appUrls.setupApp(groupId) : appUrls.setup(groupId, step);
};
