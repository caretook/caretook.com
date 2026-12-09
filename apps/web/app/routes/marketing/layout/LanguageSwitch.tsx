import type { Language } from "@caretook/data/language";

import { LANGUAGE_NAMES } from "@caretook/data/language";
import { Link, useLocation } from "react-router";
import { chooseLanguage } from "~/lib/i18n/chooseLanguage";

import { pageAt, pageLanguages, pagePath } from "../site/pages";

/** The page on screen in the site's other language. */
export type OtherAddress = { language: Language; path: string };

/** This page's address in its other language, or null when it has none (or isn't a site page). */
export function useOtherAddress(): OtherAddress | null {
  const here = pageAt(useLocation().pathname);
  const language = here && pageLanguages(here.id).find((lang) => lang !== here.language);
  return here && language ? { language, path: pagePath(here.id, language) } : null;
}

/**
 * The same page in the site's other language, named in that language
 * ("Español" on `/about`, "English" on `/es/about`). Following it keeps the
 * choice on this device (the cookie and its own copy), so sign-in opens in it
 * too. There's no redirect by the browser's language: the address says which
 * language a page is in.
 */
export function LanguageSwitch({
  to,
  className,
  onChoose,
}: {
  to: OtherAddress;
  className: string;
  onChoose?: () => void;
}) {
  return (
    <Link
      to={to.path}
      hrefLang={to.language}
      lang={to.language}
      data-language-switch=""
      className={className}
      onClick={() => {
        void chooseLanguage(to.language);
        onChoose?.();
      }}
    >
      {LANGUAGE_NAMES[to.language]}
    </Link>
  );
}
