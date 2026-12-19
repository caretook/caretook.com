import { BUILD_APP_ENV } from "~/lib/marketing/noindex";

import { resolveSiteUrl } from "../site/meta";
import { sitemapPaths, sitemapXml } from "../site/seo";
import { readSupportLink } from "../site/support";

// /sitemap.xml: every marketing page, Support only with a support link; staging's is empty.
// On Vercel the function serves it at runtime, where SUPPORT_PAYMENT_LINK is unset: the link the
// build saw (vite.config.ts's `define`, the value react-router.config.ts prerenders Support by) decides.
export function loader() {
  const paths = sitemapPaths(BUILD_APP_ENV, readSupportLink(import.meta.env.BUILD_SUPPORT_LINK) !== null);
  return new Response(sitemapXml(resolveSiteUrl(process.env.APP_URL), paths), {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
}
