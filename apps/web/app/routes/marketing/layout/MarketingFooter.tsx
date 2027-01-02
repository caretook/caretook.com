import { Link } from "react-router";

import { FullLogo } from "~/components/brand";
import { HELP_SITE } from "~/lib/app-shell/helpSite";
import { BAND_ALT, CONTAINER } from "../sections/look";
import { useSiteLanguage } from "../site/language";
import { MARKETING_LINKS, MARKETING_PAGES, pagePath } from "../site/pages";
import { useSupportLink } from "../site/support";
import { DemoLogos } from "./DemoLogos";
import { FRAME_WORDS } from "./frameWords";

type Page = (typeof MARKETING_PAGES)[number];
/** `site` pages listed under Legal; their area stays `site`, so they show no "English governs" notice. */
const ALSO_LEGAL: readonly Page["id"][] = ["delete-account", "accessibility"];
const inLegalColumn = (page: Page) => page.area === "legal" || ALSO_LEGAL.includes(page.id);
const SITE_PAGES = MARKETING_PAGES.filter((p) => !inLegalColumn(p) && !("unlinked" in p));
/** Listed after Help, which isn't one of the site's pages. */
const AFTER_HELP: readonly Page["id"][] = ["contact"];
const LEGAL_PAGES = MARKETING_PAGES.filter(inLegalColumn);

const linkClass = "link link-hover text-base-content/80";

/** What the demo's start page must link: its form takes an email address. */
const DEMO_PAGES = ["privacy", "terms"] as const;

/** The site's footer; on the demo build one short band: its two logos (the header's, smaller) with Privacy and Terms between. */
export function MarketingFooter() {
  // `DEMO_BUILD` is a literal at build: each build holds only its own footer.
  return import.meta.env.DEMO_BUILD ? <DemoFooter /> : <SiteFooter />;
}

function DemoFooter() {
  const language = useSiteLanguage();
  const { footer: words, pages } = FRAME_WORDS[language];
  return (
    <footer className={`border-t border-base-300 ${BAND_ALT}`}>
      <div className={`${CONTAINER} py-2`}>
        <DemoLogos
          size="footer"
          middle={
            <nav aria-label={words.siteNavLabel}>
              <ul className="flex flex-col items-center gap-x-6 gap-y-1 text-center text-sm max-[360px]:text-xs sm:flex-row sm:justify-center sm:text-base">
                {DEMO_PAGES.map((id) => (
                  <li key={id}>
                    <Link to={pagePath(id, language)} className={linkClass}>
                      {pages[id]}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          }
        />
      </div>
    </footer>
  );
}

/** The site list's links to `pages`, in the page's language. */
function PageLinks({ pages }: { pages: readonly Page[] }) {
  const language = useSiteLanguage();
  const words = FRAME_WORDS[language].pages;
  return pages.map((page) => (
    <li key={page.id}>
      <Link to={pagePath(page.id, language)} className={linkClass}>
        {words[page.id]}
      </Link>
    </li>
  ));
}

/**
 * The footer, in the page's language; a page not written in it is linked at its English address.
 * The support page is listed only when the site has a support link.
 */
function SiteFooter() {
  const language = useSiteLanguage();
  const supportLink = useSupportLink();
  const sitePages = supportLink ? SITE_PAGES : SITE_PAGES.filter((p) => p.id !== "support");
  const { footer: words } = FRAME_WORDS[language];
  return (
    <footer className={`border-t border-base-300 ${BAND_ALT}`}>
      <div className={`${CONTAINER} grid grid-cols-2 gap-6 py-14 sm:grid-cols-[2fr_1fr_1fr]`}>
        <div className="col-span-2 max-w-xs sm:col-span-1">
          <FullLogo />
          <p className="mt-3 text-base text-base-content/80">{words.blurb}</p>
        </div>
        <nav aria-label={words.siteNavLabel}>
          <h2 className="font-semibold text-primary-ink">{words.siteHeading}</h2>
          <ul className="mt-2 space-y-1 text-base leading-[1.8]">
            <PageLinks pages={sitePages.filter((p) => !AFTER_HELP.includes(p.id))} />
            <li>
              <a href={HELP_SITE} className={linkClass}>
                {words.help}
              </a>
            </li>
            <PageLinks pages={sitePages.filter((p) => AFTER_HELP.includes(p.id))} />
            <li>
              <Link to={MARKETING_LINKS.signIn} className={linkClass}>
                {words.signIn}
              </Link>
            </li>
          </ul>
        </nav>
        <nav aria-label={words.legalNavLabel}>
          <h2 className="font-semibold text-primary-ink">{words.legalHeading}</h2>
          <ul className="mt-2 space-y-1 text-base leading-[1.8]">
            <PageLinks pages={LEGAL_PAGES} />
          </ul>
        </nav>
      </div>
      {/* The year is set at prerender, so a page built last year can differ on hydration. */}
      <p className={`${CONTAINER} pb-8 text-sm text-base-content/70`} suppressHydrationWarning>
        © {new Date().getFullYear()} {words.owner}
      </p>
    </footer>
  );
}
