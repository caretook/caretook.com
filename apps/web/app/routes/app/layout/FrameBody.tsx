import type { SessionUser } from "~/lib/auth/session";
import type { EasyModeState } from "~/lib/assistant/useEasyMode";
import type { GroupRow } from "~/lib/care-groups/myGroups.sync";

import { frame } from "@caretook/data/i18n";
import { memo } from "react";
import { Link, Outlet } from "react-router";
import { Search } from "lucide-react";
import { BRAND, FullLogo } from "~/components/brand";
import { DemoNotice, PageSearch } from "~/components/shell";
import { IconButton, ToastRegion } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { toMyGroup } from "~/lib/care-groups/myGroups.sync";
import { useText } from "~/lib/i18n/useText";
import { Announcement } from "./Announcement";
import { DemoWaitlist } from "./DemoWaitlist";
import { displayName, GroupMenu } from "./GroupMenu";
import { LayoutChunk, layoutChunk } from "./layoutChunk";
import { PullToRefresh } from "./PullToRefresh";
import { SectionNav } from "./SectionNav";
import { SyncIndicator } from "./SyncIndicator";
import { TwoFactorNotice } from "./TwoFactorNotice";
import { UserMenu } from "./UserMenu";

// The /app frame's body (route.tsx lays it out), in parts memoized on what
// they show: the router renders the frame again with nothing changed (a
// fetcher's state, an urgent render with the old router state), and such a
// render reaches none of them. Parts reading the router's route context
// (links, `useNavigate`, `useParams`) still render with it.

/** The install tip's hook (`useInstallTip`), off the first load. */
const loadInstallTip = layoutChunk((chunks) => chunks.installTip());

/** The stuck notice's hook (`useStuckNotice`), loaded with the frame. */
const loadStuckNotice = layoutChunk((chunks) => chunks.stuckNotice());

/** Sends waiting problem reports (`ReportSender`), off the first load. */
export const loadReportSender = layoutChunk((chunks) => chunks.reportSender());

/** Records page opens for usage counts (`UsageRecorder`), off the first load. */
const loadUsageRecorder = layoutChunk((chunks) => chunks.usageRecorder());

/** Keeps documents on the device and uploads waiting ones (`KeptFilesRunner`), off the first load. */
const loadKeptFilesRunner = layoutChunk((chunks) => chunks.keptFilesRunner());

/** Says that a group's search is full (`SearchFullNotice`), off the first load. */
const loadSearchFullNotice = layoutChunk((chunks) => chunks.searchFullNotice());

/** Asks for the long list of medicine names (`DrugNameLoader`), off the first load. */
const loadDrugNameLoader = layoutChunk((chunks) => chunks.drugNameLoader());

/**
 * The header (fixed) and the spacer that holds its height in the page's flow.
 * It reads as an app's bar, not a site's: no logo (only the demo keeps it,
 * with its ribbon). The group menu leads, or where there is none, the group's
 * name (the easy frame) or Caretook's as a plain title, the link to `/app`.
 *
 * Below `sm`, a page with a way back puts it there instead (`PageBack`, through
 * a portal into `data-back-slot`, so nothing here renders for it): while the
 * slot holds one, CSS hides the menu or the title. Someone in several groups
 * then sees the group's name after it as plain text, on the group's own pages.
 * Its box is one line that wraps and hides what wrapped: the name goes whole
 * when it would be cut to under `--bar-name-least`, and only then is Back's label cut.
 *
 * Once such a page's title is under the bar, its name is in `data-title-slot`
 * (`BarTitle`), centred in the room between Back and the icons: Back is then
 * its arrow alone, the group's name goes, and the sync mark's place keeps one
 * width, its widest (`SyncWarning`'s "99+"; under 22.5rem the icon alone), so
 * the name never shifts as the mark comes, counts and goes. With too little
 * room for a name the bar stays as it is at the top of the page.
 */
export const FrameHeader = memo(function FrameHeader({
  user,
  groupId,
  groupFrame,
  rows,
  easy,
  pathname,
}: {
  user: SessionUser;
  /** The frame's group (the route's or, on the settings pages, the remembered one). */
  groupId: string | undefined;
  /** That group when the frame shows its menu and sections (not the easy frame). */
  groupFrame: string | undefined;
  rows: GroupRow[];
  easy: EasyModeState | null;
  pathname: string;
}) {
  const t = useText(frame);
  const group = rows.find((row) => row.id === groupId);
  const named = group && rows.length > 1 && pathname.startsWith(`${appUrls.groupHome(group.id)}/`);
  return (
    <>
      {/* The header's height in the page's flow, before it, so the announcement stays right after the header. */}
      <div aria-hidden="true" className="h-(--app-header-h) print:hidden" data-app-header-space="" />
      {/* The phone's 16px gutter up to `lg`: at 640 the section links and search need the room (headerFit). */}
      {/* Fixed (z-40: over the page's sticky headings and the offline strip, under sheets) at --app-header-h; */}
      {/* its top padding is the notch's inset (app.css). Solid: under a phone's clock, a page showing through reads as noise. */}
      <header
        data-app-header=""
        className="navbar fixed inset-x-0 top-0 z-40 h-(--app-header-h) min-h-(--app-header-h) gap-2 border-b border-base-300 bg-base-100 px-4 pt-[env(safe-area-inset-top,0px)] pb-0 lg:px-6 print:hidden"
      >
        <div
          data-region="group"
          className="group/lead flex min-w-0 flex-1 items-center gap-2 has-[[data-page-back]]:[&>[data-menu-trigger]]:hidden"
        >
          {(import.meta.env.DEMO_BUILD || !groupFrame) && (
            <Link
              to={appUrls.home()}
              className={`rounded-field ${import.meta.env.DEMO_BUILD ? "shrink-0 origin-left scale-[0.85]" : "min-w-0 group-has-[[data-page-back]]/lead:hidden"}`}
            >
              {import.meta.env.DEMO_BUILD ? (
                <FullLogo wordHiddenBelow={groupId ? "sm" : undefined} />
              ) : (
                <span data-app-title="" className="block truncate text-base font-semibold">
                  {group ? displayName(toMyGroup(group)) : BRAND.name}
                </span>
              )}
            </Link>
          )}
          <div className="-ml-px hidden h-11 min-w-0 flex-wrap content-start gap-x-1 overflow-y-clip group-has-[[data-page-back]]/lead:flex group-has-[[data-bar-title]]/lead:shrink-0">
            <div data-back-slot="" className="flex h-11 min-w-0 items-center" />
            {named && (
              <span
                data-back-group=""
                className="text-muted h-11 max-w-max group-has-[[data-bar-title]]/lead:hidden shrink-0 grow basis-(--bar-name-least) truncate text-sm leading-11"
              >
                {displayName(toMyGroup(group))}
              </span>
            )}
          </div>
          {groupFrame && <GroupMenu groupId={groupFrame} rows={rows} />}
          <div
            data-title-slot=""
            className="hidden min-w-0 flex-1 text-center has-[[data-bar-title]]:block"
          />
          <div
            data-region="status"
            className="flex shrink-0 items-center group-has-[[data-bar-title]]/lead:w-12 group-has-[[data-bar-title]]/lead:justify-end min-[22.5rem]:group-has-[[data-bar-title]]/lead:w-17"
          >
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
        {/* The demo's Ask to join (`DEMO_BUILD` is a literal at build: no other build holds it). */}
        {import.meta.env.DEMO_BUILD && (
          <div data-region="waitlist" className="flex shrink-0 items-center">
            <DemoWaitlist userId={user.id} email={user.email} />
          </div>
        )}
        {/* 4px more than the header's gap: search's and the account menu's 44px hit areas meet, never overlap. */}
        <div data-region="user" className="ml-1 flex items-center">
          <UserMenu user={user} groupId={groupId} easy={easy} severalGroups={rows.length > 1} />
        </div>
      </header>
    </>
  );
});

/** The `announcement` region under the header. */
export const FrameAnnouncement = memo(function FrameAnnouncement({
  user,
  pathname,
}: {
  user: SessionUser;
  pathname: string;
}) {
  return (
    <div data-region="announcement" className="print:hidden">
      <DemoNotice />
      <Announcement pathname={pathname} />
      <TwoFactorNotice key={user.id} user={user} pathname={pathname} />
      <LayoutChunk on load={loadSearchFullNotice} props={{}} />
    </div>
  );
});

/** The page: the outlet, under `PageSearch` (the page's search for every screen's filter links, read here once). */
export const FramePage = memo(function FramePage() {
  return (
    <PageSearch>
      <Outlet />
    </PageSearch>
  );
});

/** What the frame keeps running under the page: the lazy hooks, pull to refresh and the toast region. */
export const FrameServices = memo(function FrameServices({ userId }: { userId: string }) {
  return (
    <>
      <LayoutChunk on load={loadInstallTip} props={{ userId }} />
      <LayoutChunk on load={loadStuckNotice} props={{}} />
      <LayoutChunk on load={loadReportSender} props={{ userId }} />
      <LayoutChunk on load={loadUsageRecorder} props={{ userId }} />
      <LayoutChunk needed on load={loadKeptFilesRunner} props={{ userId }} />
      <LayoutChunk on load={loadDrugNameLoader} props={{}} />
      <PullToRefresh />
      <ToastRegion />
    </>
  );
});
