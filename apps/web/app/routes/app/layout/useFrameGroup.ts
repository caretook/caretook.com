import type { GroupContext } from "~/lib/app-shell/groupContext";
import type { GroupRow } from "~/lib/care-groups/myGroups.sync";

import { useEffect, useMemo } from "react";
import { useParams, useRouteLoaderData } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { rememberedGroup, rememberGroup } from "~/lib/app-shell/lastGroup";
import { useLiveQuery } from "~/lib/sync";
import { myGroupsQuery } from "~/lib/care-groups/myGroups.sync";

/** The groups before the device has answered. One array for every render: `useLiveQuery` treats a new `initial` as new loader data. */
export const NO_GROUPS: GroupRow[] = [];

/**
 * The group the /app frame is for, and `userId`'s groups on this device
 * (live). On a group route it's that group, which is then remembered for
 * `/app` and the settings pages (in the easy frame too) once it's known to be
 * theirs: a stale link to another one isn't. On `/app/settings` and its
 * subpages it's the remembered one while it's still theirs; before the
 * device has answered there's none yet. Elsewhere there's none.
 */
export function useFrameGroup(userId: string, pathname: string) {
  const { groupId: routeGroup } = useParams();
  const loaded = useRouteLoaderData<GroupContext>("group");
  const query = useMemo(() => myGroupsQuery(userId), [userId]);
  const rows = useLiveQuery<GroupRow>(query.sql, query.params, NO_GROUPS);
  const id = routeGroup ?? (pathname.startsWith(appUrls.settings()) ? rememberedGroup(userId) : null);
  const mine = rows.some((g) => g.id === id);
  // A group just opened is the loader's until the device's list answers.
  const member = mine || (rows === NO_GROUPS && loaded?.id === routeGroup);
  useEffect(() => {
    if (member && routeGroup) rememberGroup(userId, routeGroup);
  }, [member, userId, routeGroup]);
  return { groupId: routeGroup ?? (mine && id ? id : undefined), rows };
}
