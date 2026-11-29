import type { Route } from "./+types/route";

import type { GroupContext } from "~/lib/app-shell/groupContext";

import { isRouteErrorResponse, Link, Outlet, useLocation, useParams, useRouteLoaderData } from "react-router";
import { Search } from "lucide-react";
import { FullLogo } from "~/components/brand";
import { openQuickEntry, useOfferQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { JotIcon } from "~/components/quick-entry/JotIcon";
import { JOT } from "~/components/quick-entry/quickEntryCopy";
import { FirstSyncPending } from "~/components/shell";
import { Button, IconButton, ToastRegion } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { startSettings } from "~/lib/app-shell/me";
import { isFirstSyncPending } from "~/lib/sync/firstSync";
import { requireSession, sessionContext } from "~/lib/auth/session";
import { Announcement } from "./Announcement";
import { GroupMenu } from "./GroupMenu";
import { OfflineBanner } from "./OfflineBanner";
import { PullToRefresh } from "./PullToRefresh";
import { SectionNav, TabBar } from "./SectionNav";
import { SyncIndicator } from "./SyncIndicator";
import { UpdateNotice } from "./UpdateNotice";
import { useSeveralGroups, useEasyFrame } from "./useEasyFrame";
import { UserMenu } from "./UserMenu";

// Shared by web + native. Do not export a server `loader` or `action` from /app routes.

/**
 * Every /app screen needs a session and the local database: checked once per
 * navigation (or sign-in), then read by every loader, action and middleware
 * below as `context.get(sessionContext)`.
 */
export const clientMiddleware: Route.ClientMiddlewareFunction[] = [
  async ({ request, context }) => {
    const session = await requireSession(request);
    context.set(sessionContext, session);
    // On a new device, the settings fetch runs while the screen's routes load (B-958).
    startSettings(request, session.user.id);
  },
];

export function clientLoader({ context }: Route.ClientLoaderArgs) {
  const { user } = context.get(sessionContext);
  return { user };
}

/**
 * The frame around every /app screen. Its regions are fixed; later slices and
 * PRDs fill them (through the components named below), never restructure them:
 *
 * - header `group` (left): the Caretook link, then `GroupMenu` on group routes;
 * - header `sections` (wide screens): `SectionNav` on group routes;
 * - header `search`: the magnifier that opens the group's search, on group routes,
 *   and before it the Jot button (`openQuickEntry`: the group layout's quick
 *   entry sheet), from `sm`, on group routes but not in the easy frame, where
 *   its shortcut works too (`useOfferQuickEntry`, phones included);
 * - header `status`: `SyncIndicator`;
 * - header `user`: `UserMenu`;
 * - `announcement`: staff's banner (`Announcement`), when there is one;
 * - the outlet;
 * - `TabBar` (phones) under the outlet, on group routes, with the Jot circle
 *   where the header's Jot button would be (phones have no header button);
 * - the toast region (`ToastRegion`, every screen's toasts), and `UpdateNotice`,
 *   which toasts "A new version is ready" when a new service worker waits;
 * - `PullToRefresh`: in the installed app, a pull down from the top reloads.
 *
 * Screens outside a group (`/app`, `/app/settings`) get the header without a
 * group menu, sections or tab bar. So does a timeline in easy mode
 * (`useEasyFrame`), which keeps the search magnifier and has a reduced user
 * menu.
 */
export default function AppLayout({ loaderData }: Route.ComponentProps) {
  const { user } = loaderData;
  const { groupId } = useParams();
  const { pathname } = useLocation();
  // Easy mode's timeline: only the mark, the sync status and a reduced user menu.
  const easy = useEasyFrame(user.id, groupId, pathname);
  const groupFrame = groupId && !easy ? groupId : undefined;
  const severalGroups = useSeveralGroups(user.id);
  // Quick entry's sheet lives in the group layout: only a group that loaded has one.
  const quickEntry = !!useRouteLoaderData<GroupContext>("group") && !!groupFrame;
  // Its shortcut (`/`, Cmd/Ctrl+K) works where the button shows.
  useOfferQuickEntry(quickEntry);
  return (
    <>
      {/* The phone's 16px gutter up to `lg`: at 640 the section links, search and quick entry need the room (headerFit). */}
      <header className="navbar h-16 min-h-16 gap-2 border-b border-base-300 bg-base-100/95 px-4 backdrop-blur lg:px-6 print:hidden">
        <div data-region="group" className="flex min-w-0 flex-1 items-center gap-2">
          <Link to={appUrls.home()} className="shrink-0 rounded-field">
            <FullLogo wordHiddenBelow={groupId ? "sm" : undefined} />
          </Link>
          {groupFrame && <GroupMenu groupId={groupFrame} />}
        </div>
        <div data-region="sections" className="hidden items-center sm:flex">
          {groupFrame && <SectionNav groupId={groupFrame} pathname={pathname} />}
        </div>
        {groupId && (
          <div data-region="search" className="flex items-center gap-1">
            {quickEntry && (
              <IconButton
                onPress={openQuickEntry}
                icon={JotIcon}
                label={JOT}
                haspopup="dialog"
                className="max-sm:hidden"
              />
            )}
            <IconButton to={appUrls.search(groupId)} icon={Search} label="Search this care group" />
          </div>
        )}
        <div data-region="status" className="flex items-center">
          <SyncIndicator />
        </div>
        <div data-region="user" className="flex items-center">
          <UserMenu user={user} easy={easy} severalGroups={severalGroups} />
        </div>
      </header>
      <div data-region="announcement" className="print:hidden">
        <Announcement pathname={pathname} />
      </div>
      <OfflineBanner />
      <Outlet />
      {groupFrame && <TabBar groupId={groupFrame} pathname={pathname} jot={quickEntry} />}
      <UpdateNotice />
      <PullToRefresh />
      <ToastRegion />
    </>
  );
}

// Errors inside /app (a missing group, a failed load) render here, so the
// page keeps its frame and a way back.
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  // A new device that hasn't got the group yet (lib/sync/firstSync.ts).
  if (isFirstSyncPending(error)) return <FirstSyncPending />;
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  if (!notFound) console.error(error);
  return (
    <main className="mx-auto max-w-xl space-y-3 px-4 py-10">
      <h1 className="text-2xl font-semibold">{notFound ? "Not found" : "Something went wrong"}</h1>
      <p className="text-muted">
        {notFound ? "This page doesn't exist, or you don't have access to it." : "Try again in a moment."}
      </p>
      <Button to={appUrls.home()} variant="primary">
        Back to Caretook
      </Button>
    </main>
  );
}
