import type { Route } from "./+types/route";

import { useEffect } from "react";
import { Outlet, redirect, useLocation, useNavigate } from "react-router";
import { QuickEntrySheet } from "~/components/quick-entry";
import { getGroup, GroupProvider, setGroup, useGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { MemberLooksProvider } from "~/lib/care-groups/useMemberLooks";
import { easyRoleRedirect } from "~/lib/assistant/easyModeLock";
import { setupRedirect } from "./setupRedirect";
import { TakenToast } from "./TakenToast";
import { useSetupNudges } from "./useSetupNudges";

// Shared by web + native. `/app/groups/:groupId`: every screen about one
// care group (the timeline, an entry, group settings, later sections) is a
// child of this route.
//
// Its middleware loads the group once per navigation, before any child
// loader runs, and puts it in the router context. Children's loaders read it
// with `getGroup(context)`, and their components with `useGroup()` (live). A
// group that isn't on the device is `notOnDevice` (the /app error boundary's
// 404, or "Syncing your care groups…" on a new device), thrown by
// `getGroup` from the loaders (see lib/app-shell/group.tsx for why not the middleware).
//
// A member with an easy role (Easy helper, Easy viewer) is sent to the
// timeline from every group route closed to them, or to their own page for it
// (`lib/assistant/easyModeLock.ts`): by the middleware on each navigation, and
// by `EasyRoleRedirect` when the role arrives by sync while they're on one.
//
// The person who sets the group up is sent to its setup pages on their first
// open of it, from any group page, and a member who just joined to the
// welcome page (`setupRedirect`). They get its setup nudges here, and other
// members theirs by role, over every group page but the setup and welcome
// pages (`useSetupNudges`).
//
// The quick entry sheet is mounted here, once, for every group page; the
// frame's header button opens it (`openQuickEntry`). So is the toast for a
// change refused because someone else already has it (`TakenToast`).

export const clientMiddleware: Route.ClientMiddlewareFunction[] = [
  async ({ request, params, context }) => {
    const { db } = context.get(sessionContext);
    await setGroup(context, db, params.groupId);
    let group: ReturnType<typeof getGroup> | null = null;
    try {
      group = getGroup(context);
    } catch {
      // No group: the loaders throw its error.
    }
    const to = easyRoleRedirect({
      groupId: params.groupId,
      pathname: new URL(request.url).pathname,
      easyRole: group?.easyRole ?? false,
    });
    if (to) throw redirect(to);
    const setup = group && (await setupRedirect({ request, db, group }));
    if (setup) throw redirect(setup);
  },
];

export function clientLoader({ context }: Route.ClientLoaderArgs) {
  return getGroup(context);
}

export default function GroupLayout({ loaderData }: Route.ComponentProps) {
  // Keyed on the group: another group is another page, with its own watch.
  return (
    <GroupProvider key={loaderData.id} group={loaderData}>
      <MemberLooksProvider>
        <EasyRoleRedirect />
        <SetupNudges />
        <TakenToast />
        <Outlet />
        <QuickEntrySheet />
      </MemberLooksProvider>
    </GroupProvider>
  );
}

/** An easy role that arrives (by sync) while you're on a page it closes: go where the rule sends you. */
function EasyRoleRedirect() {
  const { id, easyRole } = useGroup();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const to = easyRoleRedirect({ groupId: id, pathname, easyRole });
  useEffect(() => {
    if (to) void navigate(to, { replace: true });
  }, [to, navigate]);
  return null;
}

/** The group's setup nudges, as toasts (`useSetupNudges`). */
function SetupNudges() {
  useSetupNudges();
  return null;
}
