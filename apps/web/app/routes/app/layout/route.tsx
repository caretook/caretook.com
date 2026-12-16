import type { Route } from "./+types/route";

import type { GroupContext } from "~/lib/app-shell/groupContext";

import { common, frame } from "@caretook/data/i18n";
import { useEffect, useLayoutEffect } from "react";
import { isRouteErrorResponse, Link, Outlet, useLocation, useRouteLoaderData } from "react-router";
import { Search } from "lucide-react";
import { FullLogo } from "~/components/brand";
import { useOfferQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { DemoNotice, FirstSyncPending, PageSearch } from "~/components/shell";
import { useReportProblem } from "~/components/problem-report";
import { SupportHelp } from "~/components/support";
import { Button, IconButton, ToastRegion } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { startSettings } from "~/lib/app-shell/me";
import { noteError } from "~/lib/app-shell/recentErrors";
import { useKeptFilesRunner } from "~/lib/documents/keptFiles";
import { enterApp } from "~/lib/i18n/language";
import { useSavedLanguage } from "~/lib/i18n/savedLanguage";
import { useText } from "~/lib/i18n/useText";
import { syncUserId } from "~/lib/sync";
import { isFirstSyncPending } from "~/lib/sync/firstSync";
import { holdPage, requireSession, sessionContext } from "~/lib/auth/session";
import { Announcement } from "./Announcement";
import { GroupMenu } from "./GroupMenu";
import { LayoutChunk, layoutChunk } from "./layoutChunk";
import { JotButton } from "./JotButton";
import { OfflineBanner } from "./OfflineBanner";
import { PullToRefresh } from "./PullToRefresh";
import { SectionNav, TabBar } from "./SectionNav";
import { SyncIndicator } from "./SyncIndicator";
import { useEasyFrame } from "./useEasyFrame";
import { useFrameGroup } from "./useFrameGroup";
import { useUpdateNotice } from "./useUpdateNotice";
import { TwoFactorNotice } from "./TwoFactorNotice";
import { UserMenu } from "./UserMenu";
import { useScrolledDown } from "./useScrolledDown";

// Shared by web + native. Do not export a server `loader` or `action` from /app routes.

/** The install tip's hook (`useInstallTip`), off the first load. */
const loadInstallTip = layoutChunk((chunks) => chunks.installTip());

/** The stuck notice's hook (`useStuckNotice`), loaded with the frame. */
const loadStuckNotice = layoutChunk((chunks) => chunks.stuckNotice());

/** Sends waiting problem reports (`ReportSender`), off the first load. */
const loadReportSender = layoutChunk((chunks) => chunks.reportSender());

/** The run of a save refused because someone else has signed in: its context, which the run after it shares. */
let refused: unknown;

/**
 * Every /app screen needs a session and the local database: checked once per
 * navigation (or sign-in), then read by every loader, action and middleware
 * below as `context.get(sessionContext)`.
 *
 * After a save answered with a 401 (`refusedFor`) the router loads nothing
 * again, but still runs the middleware for the page, where the session check,
 * the settings and the setup redirect would replace it and what was typed. So
 * that run ends at once, loading nothing. Only for the page's own address: a
 * navigation under way is checked as usual.
 */
export const clientMiddleware: Route.ClientMiddlewareFunction[] = [
  async ({ request, context }, next) => {
    if (context === refused && request.url === document.URL) return {};
    const session = await requireSession(request);
    context.set(sessionContext, session);
    // On a new device, the settings fetch runs while the screen's routes load (B-958).
    startSettings(request, session.user.id);
    const results = Object.values(await next()) as { result?: { init?: ResponseInit } | null }[];
    if (results.some(({ result }) => result?.init?.status === 401)) refused = context;
  },
];

export async function clientLoader({ context }: Route.ClientLoaderArgs) {
  const { user } = context.get(sessionContext);
  // A signed-out page loads only its own text.
  await enterApp();
  return { user };
}

/**
 * The frame around every /app screen. Its regions are fixed; later slices and
 * PRDs fill them (through the components named below), never restructure them:
 *
 * - header `group` (left): the Caretook link, then `GroupMenu` on group routes,
 *   then `status`: `SyncIndicator`, right after the group menu (or the link),
 *   at every width, so its badges coming and going move nothing else (the
 *   group menu's name truncates for them when the header is tight);
 * - header `sections` (wide screens): `SectionNav` on group routes;
 * - header `search`: the magnifier that opens the group's search, on group routes;
 * - header `user`: `UserMenu`;
 * - `announcement`: `DemoNotice` on the demo build, then staff's banner
 *   (`Announcement`), when there is one, then `TwoFactorNotice`, for someone
 *   who must turn on two-factor sign-in;
 * - the outlet, under `PageSearch` (the page's search for its filter links);
 * - `TabBar` (phones) under the outlet, on group routes, with the Jot circle;
 * - from `sm`, the Jot button fixed lower right (`JotButton place="corner"`:
 *   the group layout's quick entry sheet), on group routes but not in the
 *   easy frame, where its shortcut works too (`useOfferQuickEntry`, phones
 *   included). Only for a member who can log (`canLog`): a Viewer has no
 *   Jot circle, button or keys;
 * - the toast region (`ToastRegion`, every screen's toasts), and `useUpdateNotice`,
 *   which toasts "A new version is ready" when a new service worker waits;
 * - `InstallTip` (lazy): `useInstallTip`, a toast on how to install the app, on a phone;
 * - `StuckNotice` (lazy): `useStuckNotice`, a toast with Reload when the local database stops answering after a resume;
 * - `ReportSender` (lazy): sends problem reports waiting on the device, with a toast when one was refused;
 * - `PullToRefresh`: in the installed app, a pull down from the top reloads;
 * - `useKeptFilesRunner`: keeps the user's wanted documents on the device for opening offline.
 *
 * The header stays at the top of the screen (fixed, over an in-flow spacer of
 * its full height, so it never moves the page): 64px at the top of the page,
 * 48px once the page has scrolled a few pixels (`useScrolledDown`), its height
 * eased by app.css's `--app-header-h`, which sticky headings below it use as
 * their `top`. Its controls keep their size, each with a 44px hit area
 * (`hitArea`) that fits the compact height, so they stay as easy to tap.
 *
 * The account's settings pages (`/app/settings` and under it) keep the header
 * and tab bar of the group last opened on this device, while it's still theirs
 * (`useFrameGroup`), with no section current and no Jot (circle, corner button
 * or keys: its sheet lives in the group layout). With no such group, and on
 * the other screens outside a group (`/app`, New care group), the header has
 * no group menu, sections, search or tab bar. A timeline in easy mode, and
 * every group and settings page for an easy role (`useEasyFrame`), has no
 * group menu, sections or tab bar either, but keeps the search magnifier and
 * has a reduced user menu.
 */
export default function AppLayout({ loaderData }: Route.ComponentProps) {
  const t = useText(frame);
  const { user } = loaderData;
  // Another person's session, whichever check finds it, replaces this page.
  useLayoutEffect(() => holdPage(user.id), [user.id]);
  useSavedLanguage(user.id);
  useUpdateNotice();
  useKeptFilesRunner(user.id);
  const { pathname } = useLocation();
  // The route's group or, on the settings pages, the remembered one.
  const { groupId, rows } = useFrameGroup(user.id, pathname);
  // Easy mode's timeline: only the mark, the sync status and a reduced user menu.
  const easy = useEasyFrame(user.id, groupId, pathname, rows);
  const groupFrame = groupId && !easy ? groupId : undefined;
  // Quick entry's sheet lives in the group layout: only a group that loaded has one.
  // Offered only to a member who can log: a Viewer gets no Jot button, tab or keys.
  const quickEntry = !!useRouteLoaderData<GroupContext>("group")?.canLog && !!groupFrame;
  // Its shortcut (`/`, Cmd/Ctrl+K) works where the button shows.
  useOfferQuickEntry(quickEntry);
  const compact = useScrolledDown();
  return (
    <>
      {/* The header's full height in the page's flow, before it, so the announcement stays right after the header. */}
      <div aria-hidden="true" className="h-16 print:hidden" data-app-header-space="" />
      {/* The phone's 16px gutter up to `lg`: at 640 the section links and search need the room (headerFit). */}
      {/* Fixed (z-40: over the page's sticky headings and the offline strip, under sheets) at --app-header-h. */}
      <header
        data-app-header=""
        data-compact={compact ? "" : undefined}
        className="navbar fixed inset-x-0 top-0 z-40 h-(--app-header-h) min-h-(--app-header-h) gap-2 border-b border-base-300 bg-base-100/95 px-4 py-0 backdrop-blur lg:px-6 print:hidden"
      >
        <div data-region="group" className="flex min-w-0 flex-1 items-center gap-2">
          <Link
            to={appUrls.home()}
            className={`shrink-0 origin-left rounded-field motion-safe:transition-transform motion-safe:duration-(--motion) motion-safe:ease-(--motion-ease) ${compact ? "scale-[0.85]" : ""}`}
          >
            <FullLogo wordHiddenBelow={groupId ? "sm" : undefined} />
          </Link>
          {groupFrame && <GroupMenu groupId={groupFrame} rows={rows} />}
          <div data-region="status" className="flex shrink-0 items-center">
            <SyncIndicator />
          </div>
        </div>
        <div data-region="sections" className="hidden items-center sm:flex">
          {groupFrame && <SectionNav groupId={groupFrame} pathname={pathname} />}
        </div>
        {groupId && (
          <div data-region="search" className="flex items-center gap-1">
            <IconButton to={appUrls.search(groupId)} icon={Search} label={t("group.search")} hitArea />
          </div>
        )}
        {/* 4px more than the header's gap: search's and the account menu's 44px hit areas meet, never overlap. */}
        <div data-region="user" className="ml-1 flex items-center">
          <UserMenu user={user} easy={easy} severalGroups={rows.length > 1} />
        </div>
      </header>
      <div data-region="announcement" className="print:hidden">
        <DemoNotice />
        <Announcement pathname={pathname} />
        <TwoFactorNotice key={user.id} user={user} pathname={pathname} />
      </div>
      <OfflineBanner />
      {/* The page's search for every screen's filter links, read here once (`PageSearch`). */}
      <PageSearch>
        <Outlet />
      </PageSearch>
      {groupFrame && <TabBar groupId={groupFrame} pathname={pathname} jot={quickEntry} />}
      {quickEntry && <JotButton place="corner" />}
      <LayoutChunk on load={loadInstallTip} props={{ userId: user.id }} />
      <LayoutChunk on load={loadStuckNotice} props={{}} />
      <LayoutChunk on load={loadReportSender} props={{ userId: user.id }} />
      <PullToRefresh />
      <ToastRegion />
    </>
  );
}

// Errors inside /app (a missing group, a failed load) render here, so the
// page keeps its frame and a way back, and "Report a problem" (the email link
// when no one is known on this device). With the layout gone, the one sender of
// waiting reports runs here, `quiet`: there is no toast region to say one was refused.
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const t = useText(frame);
  const shared = useText(common);
  // Whose copy is open; no one when the app failed before it opened.
  const userId = syncUserId();
  const problem = useReportProblem(userId ?? "");
  // In the frame's place: the loader's user is still the first person's behind it.
  useLayoutEffect(() => holdPage(), []);
  // A new device that hasn't got the group yet (lib/sync/firstSync.ts).
  const syncing = isFirstSyncPending(error);
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const logs = !syncing && !notFound;
  useEffect(() => {
    // For the next report's details.
    noteError(error);
    // Here, not in render: the sync state renders this again and again.
    if (logs) console.error(error);
  }, [error, logs]);
  if (syncing) return <FirstSyncPending />;
  return (
    <main className="mx-auto max-w-xl space-y-3 px-4 py-10">
      <h1 className="text-2xl font-semibold">
        {notFound ? t("error.notFoundTitle") : shared("errors.generic")}
      </h1>
      <p className="text-muted">{t(notFound ? "error.notFound" : "error.tryAgain")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button to={appUrls.home()} variant="primary">
          {t("error.back")}
        </Button>
        {userId !== null && <Button onClick={problem.open}>{t("account.report")}</Button>}
      </div>
      {userId === null && <SupportHelp />}
      {problem.sheet}
      {userId !== null && <LayoutChunk on load={loadReportSender} props={{ userId, quiet: true }} />}
    </main>
  );
}
