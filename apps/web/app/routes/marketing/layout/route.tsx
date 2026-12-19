import { useState } from "react";
import { Outlet, useLocation } from "react-router";

import { BUILD_APP_ENV, isDemoBuild } from "~/lib/marketing/noindex";
import { WaitlistDialog } from "../home/WaitlistDialog";
import { resolveSiteUrl } from "../site/meta";
import { readSupportLink } from "../site/support";
import { MarketingAnalytics } from "./MarketingAnalytics";
import { MarketingFooter } from "./MarketingFooter";
import { MarketingHeader } from "./MarketingHeader";
import { SITE_LOOK } from "../sections/look";
import { SkipLink } from "./SkipLink";
import { useHashMotion } from "./useHashMotion";
import { WaitlistLinkContext } from "./waitlistLink";

/**
 * The marketing frame (web build only): skip link, header, the page, footer,
 * and the waitlist dialog.
 * Pages are prerendered at build. Nothing here imports from `routes/app/`,
 * `lib/sync/` or the editor, so no app chunk loads on a marketing page.
 */

// The canonical origin for meta tags, sitemap and robots: APP_URL, read on
// the server (at prerender), so client navigations reuse the same value.
// The support link is the one the build saw (vite.config.ts's `define`): SUPPORT_PAYMENT_LINK itself
// is unset on Vercel, where the function may serve a page or its data. Read it only in a server loader:
// anywhere else puts it in the client's scripts.
export function loader() {
  return {
    siteUrl: resolveSiteUrl(process.env.APP_URL),
    supportLink: readSupportLink(import.meta.env.BUILD_SUPPORT_LINK),
  };
}

// It never changes, so nothing asks the server for it again: closing the
// waitlist (a navigation that takes the hash away) works offline.
export const shouldRevalidate = () => false;

/** The demo has no waitlist: its home is the start page, and the waitlist's links simply lead there. */
const DEMO = isDemoBuild(BUILD_APP_ENV);

export default function MarketingLayout() {
  useHashMotion();
  // The history entry a waitlist link opened the dialog on: going to another entry closes it.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const { key } = useLocation();
  return (
    <WaitlistLinkContext value={DEMO ? null : () => setOpenedOn(key)}>
      <div className={`flex min-h-dvh flex-col bg-base-100 text-lg ${SITE_LOOK}`}>
        <SkipLink />
        <MarketingHeader />
        <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
          <Outlet />
        </main>
        <MarketingFooter />
        {!DEMO && <WaitlistDialog openedHere={openedOn === key} onClosed={() => setOpenedOn(null)} />}
        <MarketingAnalytics />
      </div>
    </WaitlistLinkContext>
  );
}
