import type { Language } from "@caretook/data/language";

import { DEFAULT_LANGUAGE } from "@caretook/data/language";
import { useEffect, useState } from "react";
import { useMatches } from "react-router";
import { documentLanguage } from "~/lib/i18n/documentLanguage";
import { pageText } from "~/lib/i18n/language";
import { useLanguage } from "~/lib/i18n/useText";

/**
 * The site's words follow the address, not the device: a translated page's
 * route (`es/about`) is in its language, every other marketing page in
 * English. Outside the site (the header on the sign-in pages) they follow the
 * language on screen.
 */
export const useSiteLanguage = (): Language =>
  documentLanguage(
    useLanguage(),
    useMatches().map(({ id }) => id),
  );

/**
 * Loads the page's text in `language` when the device is in another, for what its forms say (a move
 * from another page brings none), and renders again once it's here.
 */
export const usePageText = (language: Language) => {
  const [, setHere] = useState<Language>();
  useEffect(() => {
    let live = true;
    pageText(language).then(
      () => live && setHere(language),
      (e: unknown) => console.warn("Couldn't load the page's text", e),
    );
    return () => {
      live = false;
    };
  }, [language]);
};

/** The language of a page's meta tags, from its `meta` matches. */
export const metaLanguage = (matches: readonly ({ id: string } | undefined)[]): Language =>
  documentLanguage(
    DEFAULT_LANGUAGE,
    matches.flatMap((match) => (typeof match?.id === "string" ? [match.id] : [])),
  );
