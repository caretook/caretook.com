import { useEffect } from "react";
import { useLocation } from "react-router";

import { arrivalFor } from "~/lib/marketing/arrival";
import { onDemo } from "~/lib/marketing/noindex";
import { pageAt } from "../site/pages";

/**
 * The marketing site's one analytics hook point: tells our own server that a
 * public page was opened, for its daily totals. It sends the page's path and,
 * for the page the browser loaded, the name of the site that sent the visit.
 * Never a cookie, an id, the address's query or hash, or a full referrer, and
 * nothing to anyone else; nothing is stored on the device. Production builds
 * only, not the demo. What it sends is promised in the privacy policy.
 */
export function MarketingAnalytics() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!import.meta.env.PROD || onDemo() || !pageAt(pathname)) return;
    void fetch("/api/page-count", {
      method: "POST",
      keepalive: true,
      credentials: "omit",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: pathname, source: arrivalFor(pathname) }),
    }).catch(() => {
      // A lost count only lowers a total: no retry, no queue, nothing to tell the visitor.
    });
  }, [pathname]);
  return null;
}
