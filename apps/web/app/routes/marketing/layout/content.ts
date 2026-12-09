import type { Translated } from "../sections/types";

import { MARKETING_PAGES, type MarketingPageId } from "../site/pages";

/**
 * The marketing frame's own words: the header, footer, skip link, the shared
 * sections' own words and each page's link text (English from `site/pages.ts`). Kept here, not inline, so
 * the claims test (`site/claims.test.ts`) reads them with every page's copy;
 * `content.es.ts` has them in Spanish.
 */
export const layoutContent = {
  header: {
    homeLabel: "Caretook home",
    signIn: "Sign in",
    waitlist: "Join the waitlist",
    menu: "Menu",
    navLabel: "Main",
  },
  footer: {
    blurb: "A shared place for a family to keep track of someone's care.",
    siteHeading: "Caretook",
    siteNavLabel: "Site",
    signIn: "Sign in",
    legalHeading: "Legal",
    legalNavLabel: "Legal",
    owner: "Caretook",
  },
  skipLink: "Skip to content",
  sections: {
    /** The features page's jump links. */
    onThisPage: "On this page",
    /** The badge on a section still to be written. */
    toBeWritten: "To be written",
  },
  pages: Object.fromEntries(MARKETING_PAGES.map((page) => [page.id, page.label])) as Record<
    MarketingPageId,
    string
  >,
};

export type LayoutContent = Translated<typeof layoutContent>;
