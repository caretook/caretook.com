import { Link } from "react-router";

import { FullLogo } from "~/components/brand";
import { BAND_ALT, CONTAINER } from "../sections/look";
import { useSiteLanguage } from "../site/language";
import { MARKETING_LINKS, MARKETING_PAGES, pagePath } from "../site/pages";
import { FRAME_WORDS } from "./frameWords";

const SITE_PAGES = MARKETING_PAGES.filter((p) => p.area === "site");
const LEGAL_PAGES = MARKETING_PAGES.filter((p) => p.area === "legal");

const linkClass = "link link-hover text-base-content/80";

/** The footer, in the page's language; a page not written in it is linked at its English address. */
export function MarketingFooter() {
  const language = useSiteLanguage();
  const { footer: words, pages } = FRAME_WORDS[language];
  return (
    <footer className={`border-t border-base-300 ${BAND_ALT}`}>
      <div className={`${CONTAINER} grid gap-8 py-10 sm:grid-cols-3`}>
        <div>
          <FullLogo />
          <p className="mt-3 text-base text-base-content/80">{words.blurb}</p>
        </div>
        <nav aria-label={words.siteNavLabel}>
          <h2 className="font-semibold">{words.siteHeading}</h2>
          <ul className="mt-2 space-y-1 text-base">
            {SITE_PAGES.map((page) => (
              <li key={page.id}>
                <Link to={pagePath(page.id, language)} className={linkClass}>
                  {pages[page.id]}
                </Link>
              </li>
            ))}
            <li>
              <Link to={MARKETING_LINKS.signIn} className={linkClass}>
                {words.signIn}
              </Link>
            </li>
          </ul>
        </nav>
        <nav aria-label={words.legalNavLabel}>
          <h2 className="font-semibold">{words.legalHeading}</h2>
          <ul className="mt-2 space-y-1 text-base">
            {LEGAL_PAGES.map((page) => (
              <li key={page.id}>
                <Link to={pagePath(page.id, language)} className={linkClass}>
                  {pages[page.id]}
                </Link>
              </li>
            ))}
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
