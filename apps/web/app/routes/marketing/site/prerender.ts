import { SITE_ADDRESSES } from "./pages";

// Apart from pages.ts, which every page's first load holds: only the build and the server read this.

/** Resource routes the web build also prerenders. */
const MARKETING_RESOURCES = ["/sitemap.xml", "/robots.txt"] as const;

/** Every path the web build prerenders to static files: each page in each of its languages. */
export const PRERENDER_PATHS: string[] = [...SITE_ADDRESSES.map((a) => a.path), ...MARKETING_RESOURCES];
