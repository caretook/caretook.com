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
    waitlist: "Join the beta",
    demo: "Try a demo",
    menu: "Menu",
    navLabel: "Main",
    /** The demo's link to the main site: this, above "Caretook". */
    backTo: "Go back to",
  },
  footer: {
    blurb: "A shared place for a family to keep track of someone's care.",
    siteHeading: "Caretook",
    siteNavLabel: "Site",
    /** The link to the help site, which is in English. */
    help: "Help",
    signIn: "Sign in",
    legalHeading: "Legal",
    legalNavLabel: "Legal",
    owner: "Caretook",
  },
  skipLink: "Skip to content",
  sections: {
    /** The features page's group links, and a legal page's contents. */
    onThisPage: "On this page",
    /** A product tour's round buttons, beside its picture. */
    previousPicture: "Previous picture",
    nextPicture: "Next picture",
  },
  /** The legal pages' own words (`LegalPage`). `{path}` and `{heading}` are filled in. */
  legal: {
    draftTitle: "DRAFT, not yet reviewed.",
    draftBody:
      "This text is a draft for legal review. It isn't final and may change before Caretook opens to the public.",
    lastUpdated: "Last updated",
    inPlainWords: "In plain words",
    sectionLink: "Link to this section: {heading}",
    /** Shown on a translation only: the English text governs. `{path}` is the English page. */
    governing:
      "This is a courtesy translation. If the Spanish and English texts differ, the [English version]({path}) governs.",
  },
  pages: Object.fromEntries(MARKETING_PAGES.map((page) => [page.id, page.label])) as Record<
    MarketingPageId,
    string
  >,
};

export type LayoutContent = Translated<typeof layoutContent>;
