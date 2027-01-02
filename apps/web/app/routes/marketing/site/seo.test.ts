import { describe, expect, it } from "vitest";

import { isNoindex, robotsMeta, ROBOTS_NOINDEX } from "../../../lib/marketing/noindex";
import { MARKETING_PAGES, pageLanguages, pagePath } from "./pages";
import { PRERENDER_PATHS } from "./prerender";
import { isDisallowed, prerenderPaths, robotsTxt, ROBOTS_DISALLOW, sitemapPaths, sitemapXml } from "./seo";

/** The pages written in Spanish, by `pages.ts`'s own list: what every list of Spanish addresses must equal. */
const SPANISH = MARKETING_PAGES.filter((p) => pageLanguages(p.id).includes("es")).map((p) =>
  pagePath(p.id, "es"),
);
/** Every page's English address, then the Spanish ones. */
const SITE = [...MARKETING_PAGES.map((p) => p.path), ...SPANISH];
/** What the sitemap lists: all but the video's page, which only its Share button hands out (the user's word). */
const UNLISTED = ["/video", "/es/video"];
const LISTED = SITE.filter((path) => !UNLISTED.includes(path));
const sorted = (paths: readonly (string | undefined)[]) => [...paths].sort();

const PRIVATE = [
  "/app",
  "/app/groups/x/timeline",
  "/admin",
  "/invite/abc",
  "/join",
  "/join/CODE",
  "/api/auth/jwks",
  "/rpc/me.get",
  "/dev/mail",
  "/sign-in",
  "/sign-out",
];

describe("sitemapXml", () => {
  const xml = sitemapXml("https://caretook.com");
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

  it("lists every marketing page but the unlinked one as an absolute URL, and exactly the Spanish ones at their /es/ address", () => {
    expect(SPANISH.length).toBeGreaterThan(0);
    expect(sorted(locs)).toEqual(sorted(LISTED.map((path) => `https://caretook.com${path}`)));
  });

  it("lists none of the private paths", () => {
    for (const path of PRIVATE) expect(locs).not.toContain(`https://caretook.com${path}`);
  });

  it("is a sitemaps.org urlset", () => {
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n')).toBe(true);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
  });

  it("escapes XML in URLs", () => {
    expect(sitemapXml("https://caretook.com", ["/a?b=1&c=2"])).toContain(
      "<loc>https://caretook.com/a?b=1&amp;c=2</loc>",
    );
  });
});

describe("robotsTxt", () => {
  const txt = robotsTxt("https://caretook.com");
  const lines = txt.split("\n");

  it("allows the site and disallows the app and private paths", () => {
    expect(lines).toContain("User-agent: *");
    expect(lines).toContain("Allow: /");
    for (const path of ["/app", "/admin", "/invite", "/join", "/api", "/rpc", "/dev"]) {
      expect(lines).toContain(`Disallow: ${path}`);
    }
    expect(lines.filter((l) => l.startsWith("Disallow:"))).toHaveLength(ROBOTS_DISALLOW.length);
  });

  it("points at the sitemap", () => {
    expect(lines).toContain("Sitemap: https://caretook.com/sitemap.xml");
  });

  it("disallows the private paths and none of the public ones (prefix rules)", () => {
    for (const path of PRIVATE.filter((p) => !p.startsWith("/sign-"))) expect(isDisallowed(path)).toBe(true);
    for (const path of PRERENDER_PATHS) expect(isDisallowed(path)).toBe(false);
    // Brand assets sit outside the disallowed prefixes too (not /apple-touch-icon.png).
    for (const path of [
      "/favicon.svg",
      "/icons/apple-touch-icon.png",
      "/og-default.png",
      "/site.webmanifest",
    ]) {
      expect(isDisallowed(path)).toBe(false);
    }
  });
});

describe("PRERENDER_PATHS", () => {
  it("is every marketing page, the Spanish ones at /es/ too, plus the sitemap and robots, once each", () => {
    expect(sorted(PRERENDER_PATHS)).toEqual(sorted([...SITE, "/sitemap.xml", "/robots.txt"]));
    expect(new Set(PRERENDER_PATHS).size).toBe(PRERENDER_PATHS.length);
  });

  it("is what the build prerenders with a support link; without one, all but the Support addresses", () => {
    expect(prerenderPaths(true)).toEqual(PRERENDER_PATHS);
    expect(sorted(prerenderPaths(false))).toEqual(
      sorted(PRERENDER_PATHS.filter((path) => !["/support", "/es/support"].includes(path))),
    );
  });
});

// Staging is public but never indexed: APP_ENV=staging,
// baked in at build. Production and unset (dev, tests, check builds) are unchanged.
describe("noindex on staging", () => {
  it("disallows everything in robots.txt, with no sitemap", () => {
    expect(robotsTxt("https://staging.caretook.com", "staging")).toBe("User-agent: *\nDisallow: /\n");
  });

  it("keeps production's and dev's robots.txt as they were", () => {
    for (const appEnv of ["production", undefined, ""]) {
      expect(robotsTxt("https://caretook.com", appEnv)).toBe(robotsTxt("https://caretook.com"));
    }
    expect(robotsTxt("https://caretook.com", "production")).toContain("Allow: /");
  });

  it("lists nothing in the sitemap", () => {
    expect(sitemapPaths("staging")).toEqual([]);
    const xml = sitemapXml("https://staging.caretook.com", sitemapPaths("staging"));
    expect(xml).not.toContain("<url>");
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
  });

  it("keeps every page in production's and dev's sitemap", () => {
    for (const appEnv of ["production", undefined]) {
      expect(sorted(sitemapPaths(appEnv))).toEqual(sorted(LISTED));
      expect(sitemapXml("https://caretook.com", sitemapPaths(appEnv))).toBe(
        sitemapXml("https://caretook.com"),
      );
    }
  });

  it("leaves both Support addresses out without a support link, and only them", () => {
    const support = pageLanguages("support").map((language) => pagePath("support", language));
    expect(support).toEqual(["/support", "/es/support"]);
    expect(sorted(sitemapPaths(undefined, false))).toEqual(
      sorted(LISTED.filter((p) => !support.includes(p))),
    );
    expect(sitemapPaths(undefined, true)).toEqual(sitemapPaths(undefined));
  });

  it("gives every page a robots meta tag on staging only", () => {
    expect(robotsMeta("staging")).toEqual({ name: "robots", content: "noindex, nofollow" });
    expect(ROBOTS_NOINDEX).toBe("noindex, nofollow");
    for (const appEnv of ["production", undefined, "", "Staging-ish"])
      expect(robotsMeta(appEnv)).toBeUndefined();
    expect(isNoindex(" staging ")).toBe(true);
    expect(isNoindex("demo")).toBe(true);
  });
});
