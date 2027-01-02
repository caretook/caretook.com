import { type RouteConfigEntry, index, layout, route } from "@react-router/dev/routes";

import { MARKETING_PAGES, pageLanguages, pagePath, translatedRouteId } from "./site/pages";

/**
 * A translated page's routes: its own module again, at its address in each
 * language besides English (`/es/about`), under an id naming the language.
 */
const translatedRoutes: RouteConfigEntry[] = MARKETING_PAGES.flatMap((page) =>
  pageLanguages(page.id)
    .slice(1)
    .map((language) =>
      route(pagePath(page.id, language).slice(1), `routes/marketing/${page.id}/route.tsx`, {
        id: translatedRouteId(page.id, language),
      }),
    ),
);

// The marketing site (web only): prerendered at build (react-router.config.ts);
// its paths are listed in routes/marketing/site/pages.ts. New pages append here.
export const marketingRoutes: RouteConfigEntry[] = [
  layout("routes/marketing/layout/route.tsx", { id: "marketing" }, [
    index("routes/marketing/home/route.tsx"),
    route("features", "routes/marketing/features/route.tsx"),
    route("faq", "routes/marketing/faq/route.tsx"),
    route("about", "routes/marketing/about/route.tsx"),
    route("contact", "routes/marketing/contact/route.tsx"),
    route("privacy", "routes/marketing/privacy/route.tsx"),
    route("terms", "routes/marketing/terms/route.tsx"),
    route("health-data-privacy", "routes/marketing/health-data-privacy/route.tsx"),
    route("delete-account", "routes/marketing/delete-account/route.tsx"),
    route("accessibility", "routes/marketing/accessibility/route.tsx"),
    route("support", "routes/marketing/support/route.tsx"),
    route("video", "routes/marketing/video/route.tsx"),
    ...translatedRoutes,
  ]),
  route("sitemap.xml", "routes/marketing/sitemap/route.ts"),
  route("robots.txt", "routes/marketing/robots/route.ts"),
];
