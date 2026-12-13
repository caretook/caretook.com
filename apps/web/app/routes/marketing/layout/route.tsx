import { useEffect, useRef } from "react";
import { useLocation } from "react-router";
import { OpenWaitlist } from "./waitlist";
import { WaitlistDialog } from "../home/WaitlistBand";
import "./preview.css";
import { Outlet } from "react-router";

import { resolveSiteUrl } from "../site/meta";
import { MarketingAnalytics } from "./MarketingAnalytics";
import { MarketingFooter } from "./MarketingFooter";
import { MarketingHeader } from "./MarketingHeader";
import { SkipLink } from "./SkipLink";
import { useHashMotion } from "./useHashMotion";

/**
 * The marketing frame (web build only): skip link, header, the page, footer.
 * Pages are prerendered at build. Nothing here imports from `routes/app/`,
 * `lib/sync/` or the editor, so no app chunk loads on a marketing page.
 */

// The canonical origin for meta tags, sitemap and robots: APP_URL, read on
// the server (at prerender), so client navigations reuse the same value.
export function loader() {
  return { siteUrl: resolveSiteUrl(process.env.APP_URL) };
}

export default function MarketingLayout() {
  useHashMotion();
  const dialog = useRef<HTMLDialogElement>(null);
  const location = useLocation();
  function openWaitlist() {
    dialog.current?.showModal();
  }
  useEffect(() => {
    if (location.hash === "#waitlist") openWaitlist();
    else dialog.current?.close();
  }, [location]);
  return (
    <div className="marketing flex min-h-dvh flex-col bg-base-100 text-lg">
      <OpenWaitlist value={openWaitlist}>
        <SkipLink />
        <MarketingHeader />
        <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
          <Outlet />
        </main>
        <MarketingFooter />
      </OpenWaitlist>
      <WaitlistDialog dialog={dialog} />
      <MarketingAnalytics />
    </div>
  );
}
