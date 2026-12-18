import { BUILD_APP_ENV } from "~/lib/marketing/noindex";

import { resolveSiteUrl } from "../site/meta";
import { sitemapPaths, sitemapXml } from "../site/seo";
import { readSupportLink } from "../site/support";

// /sitemap.xml: every marketing page (prerendered to a static file at build),
// Support only with a support link; staging's is empty.
export function loader() {
  const paths = sitemapPaths(BUILD_APP_ENV, readSupportLink(process.env.SUPPORT_PAYMENT_LINK) !== null);
  return new Response(sitemapXml(resolveSiteUrl(process.env.APP_URL), paths), {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
}
