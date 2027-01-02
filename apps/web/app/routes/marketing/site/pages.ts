import type { Language } from "@caretook/data/language";

/**
 * The marketing site's pages (web build only): the one list the header,
 * footer, sitemap, routes and prerender config read. Pure, with only a type
 * import, because `react-router.config.ts` imports it too.
 *
 * A new marketing page appends an entry here and its route in `routes.ts`'s
 * web-only list. A page with a translation names its language in
 * `translations`: only then does it get that language's address (`/es/about`),
 * its route, prerender path, sitemap entry and alternates.
 */
export type MarketingArea = "site" | "legal";

export type MarketingPage = {
  id: string;
  path: string;
  /** The link text in the header and footer, in English (`layout/content.*.ts` has the others). */
  label: string;
  area: MarketingArea;
  /** Shown in the header's nav (and the phone menu). */
  header?: boolean;
  /** Nothing on the site links to it, nor the sitemap: only its own Share button hands out its address. */
  unlinked?: boolean;
  /** The languages besides English the page is written in. */
  translations?: readonly Language[];
};

export const MARKETING_PAGES = [
  { id: "home", path: "/", label: "Home", area: "site", translations: ["es"] },
  { id: "features", path: "/features", label: "Features", area: "site", header: true, translations: ["es"] },
  { id: "about", path: "/about", label: "About", area: "site", header: true, translations: ["es"] },
  { id: "faq", path: "/faq", label: "FAQ", area: "site", header: true, translations: ["es"] },
  { id: "contact", path: "/contact", label: "Contact", area: "site", translations: ["es"] },
  { id: "privacy", path: "/privacy", label: "Privacy policy", area: "legal", translations: ["es"] },
  { id: "terms", path: "/terms", label: "Terms", area: "legal", translations: ["es"] },
  {
    id: "health-data-privacy",
    path: "/health-data-privacy",
    label: "Consumer health data notice",
    area: "legal",
    translations: ["es"],
  },
  {
    id: "delete-account",
    path: "/delete-account",
    label: "Delete your account",
    area: "site",
    translations: ["es"],
  },
  { id: "accessibility", path: "/accessibility", label: "Accessibility", area: "site", translations: ["es"] },
  { id: "support", path: "/support", label: "Support us", area: "site", translations: ["es"] },
  { id: "video", path: "/video", label: "Video", area: "site", unlinked: true, translations: ["es"] },
] as const satisfies readonly MarketingPage[];

export type MarketingPageId = (typeof MARKETING_PAGES)[number]["id"];

/**
 * The site's source language (`ENGLISH`), every page's first. Named
 * here rather than imported: every page loads this file, and a value import of
 * the language list would split that list into a chunk of its own on every
 * first load, the app's too.
 */
export const ENGLISH: Language = "en";

const pageOf = (id: MarketingPageId): MarketingPage => MARKETING_PAGES.find((p) => p.id === id)!;

/** The languages a page is written in: English first, then its translations. */
export const pageLanguages = (id: MarketingPageId): Language[] => [
  ENGLISH,
  ...(pageOf(id).translations ?? []),
];

/**
 * A page's address in a language: English at its path, a translation under its
 * language (`/es/about`). A page not written in that language gives its
 * English address, so a link from a translated page never dead-ends.
 */
export function pagePath(id: MarketingPageId, language: Language = ENGLISH): string {
  const { path } = pageOf(id);
  if (language === ENGLISH || !pageLanguages(id).includes(language)) return path;
  return path === "/" ? `/${language}` : `/${language}${path}`;
}

/** A translated page's route id: its language, then its id (`es/about`), which sets `<html lang>`. */
export const translatedRouteId = (id: MarketingPageId, language: Language) => `${language}/${id}`;

/** Every page in every language it's written in, English first within a page. */
export const SITE_ADDRESSES = MARKETING_PAGES.flatMap((page) =>
  pageLanguages(page.id).map((language) => ({ id: page.id, language, path: pagePath(page.id, language) })),
);

/** The addresses of the pages nothing links to. */
export const UNLINKED_PATHS: readonly string[] = SITE_ADDRESSES.filter(({ id }) => pageOf(id).unlinked).map(
  ({ path }) => path,
);

/** The page at an address (a trailing slash allowed), with its language, or null off the site. */
export function pageAt(pathname: string): { id: MarketingPageId; language: Language } | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const found = SITE_ADDRESSES.find((address) => address.path === path);
  return found ? { id: found.id, language: found.language } : null;
}

/** Where the site's calls to action go, outside the marketing pages. */
export const MARKETING_LINKS = {
  signIn: "/sign-in",
  /** Access codes (`/join/:code`, from `invites`). */
  join: "/join",
  /** The waitlist dialog, open over home. */
  waitlist: "/#waitlist",
  /** The demo site (deployEnv.test.ts asserts it is `TARGET_HOSTS.demo`). */
  demo: "https://demo.caretook.com",
  /** The main site, from the demo (deployEnv.test.ts asserts it is `TARGET_HOSTS.production`). */
  mainSite: "https://caretook.com",
} as const;

/** The waitlist dialog over home in a language (English home's for a language home isn't written in). */
export const waitlistPath = (language: Language = ENGLISH) => `${pagePath("home", language)}#waitlist`;

/** About's "Our story" section in a language (the founders' story, linked from home's hero). */
export const foundersPath = (language: Language = ENGLISH) => `${pagePath("about", language)}#who`;
