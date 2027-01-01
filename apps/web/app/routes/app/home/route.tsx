import { EmptyState, List, ListRow, Loading, Notice, Page, PageHeader } from "~/components/ui";
import type { MouseEvent } from "react";
import type { Route } from "./+types/route";

import type { GroupRow } from "~/lib/care-groups/myGroups.sync";

import { groupPages } from "@caretook/data/i18n";
import { redirect, useLocation, useNavigation } from "react-router";
import { FirstSyncPending } from "~/components/shell";
import { appUrls } from "~/lib/app-shell/appUrls";
import { cameFromLostGroup } from "~/lib/app-shell/group";
import { GROUP_LIST_PARAM } from "~/lib/app-shell/urls";
import { rememberedGroup, resolveHomeGroup } from "~/lib/app-shell/lastGroup";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { formString } from "~/lib/core/form";
import { sessionContext } from "~/lib/auth/session";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { useLiveQuery, waitForFirstSync } from "~/lib/sync";
import { myGroupsQuery, toMyGroup } from "~/lib/care-groups/myGroups.sync";
import { readRows } from "~/lib/timeline/readRows.sync";
import { loadMyRequests, PendingRequests, WITHDRAW_INTENT, withdrawRequest } from "./PendingRequests";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";
import { NewGroupLink } from "./NewGroupLink";

export function meta({}: Route.MetaArgs) {
  return [{ title: pageTitle() }];
}

// Groups come from the device's synced copy. Go straight to the group last
// opened on this device, or the only group (the usual case). On a new device
// whose first sync is slow, say so (and reload when it lands) rather than
// "no care group".
//
// `?groups=1` (`appUrls.groupList`) always shows the list: easy mode has no
// group menu, so it's how a member there reaches their other groups.
export async function clientLoader({ request, context }: Route.ClientLoaderArgs) {
  const { db, user } = context.get(sessionContext);
  const synced = await waitForFirstSync(db);
  const rows = await readRows<GroupRow>(db, myGroupsQuery(db.userId));
  const listed = new URL(request.url).searchParams.has(GROUP_LIST_PARAM);
  const home = listed ? null : resolveHomeGroup({ groups: rows, remembered: rememberedGroup(db.userId) });
  if (home) throw redirect(appUrls.timeline(home));
  return { userId: db.userId, rows, synced, forUser: user.id, requests: await loadMyRequests(user.id) };
}

// The only write here: withdrawing a waiting request (online, through the
// API). The loader then runs again, so the row goes.
export async function clientAction({ request }: Route.ClientActionArgs) {
  const form = await request.formData();
  const requestId = formString(form, "requestId");
  if (form.get("intent") !== WITHDRAW_INTENT || !requestId)
    return { ok: false as const, error: textOf(groupPages)("home.failed"), issues: [] };
  return withdrawRequest(requestId, formString(form, FOR_USER_FIELD));
}

/**
 * Where a pending navigation away from this page is going (a tapped group's
 * first load can be slow), else null. The page's own reloads (after a
 * withdraw) don't count.
 */
function useLeavingTo(pathname: string): string | null {
  const navigation = useNavigation();
  const target = navigation.location?.pathname;
  return navigation.state !== "idle" && target && target !== pathname ? target : null;
}

export default function AppHome({ loaderData }: Route.ComponentProps) {
  const t = useText(groupPages);
  const query = myGroupsQuery(loaderData.userId);
  const groups = useLiveQuery<GroupRow>(query.sql, query.params, loaderData.rows).map(toMyGroup);
  const location = useLocation();
  const lostGroup = cameFromLostGroup(location.state);
  const leavingTo = useLeavingTo(location.pathname);
  // While a choice opens, it says so and no choice starts another navigation
  // (a tap or Enter on a row is swallowed; focus stays where it was).
  const stopWhileLeaving = leavingTo
    ? (event: MouseEvent<HTMLDivElement>) => event.preventDefault()
    : undefined;
  if (!loaderData.synced) return <FirstSyncPending />;
  return (
    <Page>
      <PageHeader title={t("home.title")} />
      {lostGroup && (
        <Notice tone="warning" data-lost-group="">
          {t("home.lostGroup")}
        </Notice>
      )}
      {/* Another user's requests are another list: no confirm for the last one's is left open. */}
      <PendingRequests
        key={loaderData.forUser}
        userId={loaderData.forUser}
        requests={loaderData.requests}
        groupIds={groups.map((g) => g.id)}
      />
      {groups.length === 0 ? (
        loaderData.requests.some((request) => request.status === "pending") ? null : (
          <EmptyState>{t("home.empty")}</EmptyState>
        )
      ) : (
        <div aria-busy={leavingTo ? true : undefined} onClickCapture={stopWhileLeaving}>
          <List>
            {groups.map((group) => {
              const home = appUrls.groupHome(group.id);
              // Its timeline, or wherever the group's loaders send it on.
              const opening = !!leavingTo && (leavingTo === home || leavingTo.startsWith(`${home}/`));
              return (
                <ListRow
                  key={group.id}
                  to={appUrls.timeline(group.id)}
                  data-group-choice={group.id}
                  data-opening={opening ? "" : undefined}
                  className={leavingTo && !opening ? "opacity-60" : ""}
                  trailing={opening && <Loading label={t("home.opening")} />}
                >
                  <span className="block font-semibold">{group.recipient?.displayName ?? group.name}</span>
                  <span className="text-muted block text-sm">{group.name}</span>
                </ListRow>
              );
            })}
          </List>
        </div>
      )}
      <NewGroupLink />
    </Page>
  );
}
