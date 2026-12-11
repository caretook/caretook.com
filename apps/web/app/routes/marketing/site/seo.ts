import { isNoindex } from "../../../lib/marketing/noindex";
import { absoluteUrl } from "./meta";
import { SITE_ADDRESSES } from "./pages";

/**
 * Paths crawlers stay out of: the app, staff pages, invites and access codes,
 * auth and the API, and dev tools. Robots rules match by prefix, so a public
 * page must never start with one of these (pages.ts's paths are tested).
 */
export const ROBOTS_DISALLOW = ["/app", "/admin", "/invite", "/join", "/api", "/rpc", "/dev"] as const;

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

/** Every marketing page's address in each language it's written in. */
const SITE_PATHS = SITE_ADDRESSES.map((a) => a.path);

/** The pages the sitemap lists: every marketing page in each of its languages, or none on staging. */
export const sitemapPaths = (appEnv?: string): readonly string[] => (isNoindex(appEnv) ? [] : SITE_PATHS);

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
