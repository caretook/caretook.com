// A person's choice of language, and how the device keeps it. Apart from
// language.ts, which the entry loads: a start chooses nothing.
import { LANGUAGE_COOKIE, LANGUAGE_COOKIE_MAX_AGE_SECONDS, type Language } from "@caretook/data/language";
import { applyLanguage, LANGUAGE_KEY, pageGroups, wanted } from "./language";

/** The cookie the server reads. Secure on https; not HttpOnly, as the page writes it. */
export const languageCookie = (language: Language, protocol: string) =>
  `${LANGUAGE_COOKIE}=${language}; Path=/; Max-Age=${LANGUAGE_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${
    protocol === "https:" ? "; Secure" : ""
  }`;

/** Keeps a choice on this device: the cookie and its own copy. */
export const rememberLanguage = (language: Language) => {
  try {
    document.cookie = languageCookie(language, location.protocol);
    localStorage.setItem(LANGUAGE_KEY, language);
  } catch {
    // Storage unavailable: the choice lasts until reload.
  }
};

/**
 * A person's choice: shown, then kept on this device, so what's kept is always
 * what the page could show. "failed" when its text couldn't be fetched;
 * "superseded" when a newer choice came first.
 */
export const chooseLanguage = async (
  language: Language,
  groups = pageGroups(),
): Promise<"shown" | "failed" | "superseded"> => {
  const shown = await applyLanguage(language, groups);
  if (!shown) return wanted === language ? "failed" : "superseded";
  rememberLanguage(language);
  return "shown";
};
