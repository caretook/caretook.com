import { isNoindex } from "../../../lib/marketing/noindex";
import { absoluteUrl } from "./meta";
import { SITE_ADDRESSES, UNLINKED_PATHS } from "./pages";
import { PRERENDER_PATHS } from "./prerender";

/**
 * Paths crawlers stay out of: the app, staff pages, invites and access codes,
 * auth and the API, and dev tools. Robots rules match by prefix, so a public
 * page must never start with one of these (pages.ts's paths are tested).
 */
export const ROBOTS_DISALLOW = [
  "/app",
  "/admin",
  "/invite",
  "/join",
  "/api",
  "/rpc",
  "/dev",
  "/get",
] as const;

export function isDisallowed(path: string): boolean {
  return ROBOTS_DISALLOW.some((prefix) => path.startsWith(prefix));
}

/**
 * robots.txt. On staging (`APP_ENV=staging`) it disallows everything and
 * names no sitemap; elsewhere the private prefixes only.
 */
export function robotsTxt(siteUrl: string, appEnv?: string): string {
  if (isNoindex(appEnv)) return ["User-agent: *", "Disallow: /", ""].join("\n");
  return [
    "User-agent: *",
    "Allow: /",
    ...ROBOTS_DISALLOW.map((path) => `Disallow: ${path}`),
    "",
    `Sitemap: ${absoluteUrl(siteUrl, "/sitemap.xml")}`,
    "",
  ].join("\n");
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Every marketing page's address in each language it's written in, but those nothing links to. */
const SITE_PATHS = SITE_ADDRESSES.map((a) => a.path).filter((path) => !UNLINKED_PATHS.includes(path));

/** The Support page's addresses: without a support link it isn't served, listed or prerendered. */
const SUPPORT_PATHS = SITE_ADDRESSES.filter((a) => a.id === "support").map((a) => a.path);
const withoutSupport = (paths: readonly string[]) => paths.filter((path) => !SUPPORT_PATHS.includes(path));
const SITE_PATHS_WITHOUT_SUPPORT = withoutSupport(SITE_PATHS);

/**
 * The pages the sitemap lists: every marketing page in each of its languages
 * (Support only with a support link), or none on staging.
 */
export const sitemapPaths = (appEnv?: string, hasSupportLink = true): readonly string[] => {
  if (isNoindex(appEnv)) return [];
  return hasSupportLink ? SITE_PATHS : SITE_PATHS_WITHOUT_SUPPORT;
};

/**
 * What the web build prerenders: `PRERENDER_PATHS`, less the Support page's
 * addresses without a support link (a prerender must answer 200, and Support
 * answers 404 then, from the server).
 */
export const prerenderPaths = (hasSupportLink: boolean): string[] =>
  hasSupportLink ? PRERENDER_PATHS : withoutSupport(PRERENDER_PATHS);

/** Every marketing page's URL in each of its languages (or the paths given). */
export function sitemapXml(siteUrl: string, paths: readonly string[] = SITE_PATHS) {
  const urls = paths.map((path) => `  <url><loc>${escapeXml(absoluteUrl(siteUrl, path))}</loc></url>`);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    "</urlset>",
    "",
  ].join("\n");
}
