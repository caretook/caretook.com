import type { Route } from "./+types/route";

import type { GroupContext } from "~/lib/app-shell/groupContext";

import { common, frame } from "@caretook/data/i18n";
import { useEffect, useLayoutEffect } from "react";
import { isRouteErrorResponse, useLocation, useRouteLoaderData } from "react-router";
import { useOfferQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { FirstSyncPending } from "~/components/shell";
import { useReportProblem } from "~/components/problem-report";
import { SupportHelp } from "~/components/support";
import { Button, setPrefetcher } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { prefetchPage } from "~/lib/app-shell/preloadRoutes";
import { noteError } from "~/lib/app-shell/recentErrors";
import { useKeptFilesRunner } from "~/lib/documents/keptFiles";
import { enterApp } from "~/lib/i18n/language";
import { useSavedLanguage } from "~/lib/i18n/savedLanguage";
import { useText } from "~/lib/i18n/useText";
import { syncUserId } from "~/lib/sync";
import { pushMarkDue } from "~/lib/native/pushMark";
import { isFirstSyncPending } from "~/lib/sync/firstSync";
import { holdPage, onSessionUser, requireSession, sessionContext } from "~/lib/auth/session";
import { FrameAnnouncement, FrameHeader, FramePage, FrameServices, loadReportSender } from "./FrameBody";
import { LayoutChunk } from "./layoutChunk";
import { JotButton } from "./JotButton";
import { OfflineBanner } from "./OfflineBanner";
import { TabBar } from "./SectionNav";
import { termsGate } from "./termsGate";
import { useEasyFrame } from "./useEasyFrame";
import { useFrameGroup } from "./useFrameGroup";
import { useUpdateNotice } from "./useUpdateNotice";
import { useScrolledDown } from "./useScrolledDown";

// The kit's `PrefetchLink`s (the tabs, the add menus) load their pages' code with it.
setPrefetcher(prefetchPage);

// Shared by web + native. Do not export a server `loader` or `action` from /app routes.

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
 *
 * Then `termsGate`: the settings fetch, and Caretook's terms for an account that owes them.
 */
export const clientMiddleware: Route.ClientMiddlewareFunction[] = [
  async ({ request, context }, next) => {
    if (context === refused && request.url === document.URL) return {};
    const session = await requireSession(request);
    context.set(sessionContext, session);
    const results = Object.values(await next()) as { result?: { init?: ResponseInit } | null }[];
    if (results.some(({ result }) => result?.init?.status === 401)) refused = context;
  },
  termsGate,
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
 * - header `group` (left): `GroupMenu` on group routes, else a title linking home,
 *   then `status`: `SyncIndicator`, right after the group menu (or the link),
 *   at every width, so its badges coming and going move nothing else (the
 *   group menu's name truncates for them when the header is tight);
 * - header `sections` (wide screens): `SectionNav` on group routes;
 * - header `search`: the magnifier that opens the group's search, on group routes;
 * - header `waitlist`: on the demo build only, `DemoWaitlist` (Ask to join),
 *   at every width;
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
 * - `useKeptFilesRunner`: keeps the user's wanted documents on the device for opening offline;
 * - `resumeBrowserReminders` (lazy): saves this browser's reminders again when the sign-in is a new one.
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
 *
 * The regions are memoized parts (`FrameBody.tsx`, `SectionNav`'s `TabBar`,
 * `JotButton`), given only what they show: a render of the frame that changes
 * no location, group or user (the router renders it again for a fetcher, or
 * with its old state) renders none of them again.
 */
export default function AppLayout({ loaderData }: Route.ComponentProps) {
  const { user } = loaderData;
  // Another person's session, whichever check finds it, replaces this page.
  useLayoutEffect(() => holdPage(user.id), [user.id]);
  useSavedLanguage(user.id);
  useUpdateNotice();
  useKeptFilesRunner(user.id);
  // This browser's reminders, saved under a sign-in that has ended: now and at each session check.
  // The code loads only then (the app has its own).
  useEffect(() => {
    if (import.meta.env.BUILD_TARGET === "native") return;
    const settle = () => {
      if (!pushMarkDue(user.id)) return;
      import("~/lib/calendars/browserReminders").then(
        ({ resumeBrowserReminders }) => resumeBrowserReminders(user.id),
        (e: unknown) => console.error("Couldn't load the browser's reminders", e),
      );
    };
    settle();
    return onSessionUser(settle);
  }, [user.id]);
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
      <FrameHeader
        user={user}
        groupId={groupId}
        groupFrame={groupFrame}
        rows={rows}
        easy={easy}
        pathname={pathname}
        compact={compact}
      />
      <FrameAnnouncement user={user} pathname={pathname} />
      <OfflineBanner />
      <FramePage />
      {groupFrame && <TabBar groupId={groupFrame} pathname={pathname} jot={quickEntry} />}
      {quickEntry && groupFrame && <JotButton place="corner" groupId={groupFrame} />}
      <FrameServices userId={user.id} />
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
        {userId !== null && (
          <Button variant="outlined" onClick={problem.open}>
            {t("account.report")}
          </Button>
        )}
      </div>
      {userId === null && <SupportHelp />}
      {problem.sheet}
      {userId !== null && <LayoutChunk on load={loadReportSender} props={{ userId, quiet: true }} />}
    </main>
  );
}
