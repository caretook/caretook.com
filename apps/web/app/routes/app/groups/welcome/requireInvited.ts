import type { RouterContextProvider } from "react-router";
import type { GroupContext } from "~/lib/app-shell/group";

import { isGroupRoleName } from "@caretook/data/permissions";
import { redirect } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { readSetupFacts } from "~/lib/app-shell/gettingStarted.sync";
import { getGroup } from "~/lib/app-shell/group";
import { setsUpGroup } from "~/lib/app-shell/groupSetup";
import { sessionContext } from "~/lib/auth/session";

/**
 * The group, for a loader of an invited member's pages. The person who sets the
 * group up, no role and one this build doesn't know are sent to the Timeline.
 */
export const requireInvited = async (context: Readonly<RouterContextProvider>): Promise<GroupContext> => {
  const group = getGroup(context);
  const { id, userId, role } = group;
  if (!isGroupRoleName(role)) throw redirect(appUrls.timeline(id));
  const { setup: facts } = await readSetupFacts(context.get(sessionContext).db, id, userId);
  if (setsUpGroup({ userId, role, facts })) throw redirect(appUrls.timeline(id));
  return group;
};
