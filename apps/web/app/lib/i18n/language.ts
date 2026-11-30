// The device's language: what it starts in, and how a choice is kept and applied.
// @caretook/data/language, not the schema's index: the entry loads this, and the
// index would bring its whole graph into the startup chunks (scripts/build/chunks.mjs).
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_COOKIE,
  LANGUAGE_COOKIE_MAX_AGE_SECONDS,
  languageFromCookies,
  parseLanguage,
  resolveLanguage,
  type Language,
} from "@caretook/data/language";
import { loadTranslations } from "@caretook/data/i18n";
import { deviceText, register } from "./text";
import { loadingText } from "./textLoading";

/** The device's own copy of the choice, in localStorage: what an offline or native start reads. */
export const LANGUAGE_KEY = LANGUAGE_COOKIE;

/** How long a start waits for a language's text before it goes ahead in English (it switches when it comes). */
export const START_WAIT_MS = 4_000;

/** What the device knows of its language (a parameter, so tests pass their own). */
export type DeviceInputs = {
  saved: string | null;
  cookies: string;
  browserLanguages: readonly string[];
};

/** The language a device starts in: its own copy, then the cookie, then the browser's languages. */
export const deviceLanguage = ({ saved, cookies, browserLanguages }: DeviceInputs): Language =>
  resolveLanguage({ preference: saved, cookie: languageFromCookies(cookies), browserLanguages });

/** This device's inputs. Storage and cookies can be missing or throw (private modes): then they say nothing. */
export const readDevice = (): DeviceInputs => {
  const attempt = <T>(read: () => T, or: T): T => {
    try {
      return read();
    } catch {
      return or;
    }
  };
  return {
    saved: attempt(() => localStorage.getItem(LANGUAGE_KEY), null),
    cookies: attempt(() => document.cookie, ""),
    browserLanguages: navigator.languages,
  };
};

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

/** The language asked for last: text that arrives late doesn't undo a newer choice. */
let wanted: Language = DEFAULT_LANGUAGE;

/**
 * Shows the page in `language`, once its text is here. True when it does;
 * false when the text couldn't be fetched (the page stays as it was) or a
 * newer choice came first.
 */
export const applyLanguage = async (language: Language): Promise<boolean> => {
  wanted = language;
  try {
    const groups = await loadingText(() =>
      Promise.all([loadTranslations(language, "public"), loadTranslations(language, "app")]),
    );
    for (const { ns, text, english } of groups.flat()) {
      if (!deviceText.hasResourceBundle(language, ns)) deviceText.addResourceBundle(language, ns, text);
      if (english) register(deviceText, english);
    }
  } catch (e) {
    console.warn("Couldn't load the language's text", e);
    return false;
  }
  if (wanted !== language) return false;
  if (parseLanguage(deviceText.language) !== language) await deviceText.changeLanguage(language);
  return true;
};

/**
 * A person's choice: shown, then kept on this device, so what's kept is always
 * what the page could show. "failed" when its text couldn't be fetched;
 * "superseded" when a newer choice came first.
 */
export const chooseLanguage = async (language: Language): Promise<"shown" | "failed" | "superseded"> => {
  const shown = await applyLanguage(language);
  if (!shown) return wanted === language ? "failed" : "superseded";
  rememberLanguage(language);
  return "shown";
};

/**
 * The device's start, before the first render: its language's text is loaded
 * first, so the page doesn't flash English. English loads nothing and needs no
 * wait: null.
 */
export const startLanguage = (inputs: DeviceInputs = readDevice()): Promise<unknown> | null => {
  const language = deviceLanguage(inputs);
  if (language === DEFAULT_LANGUAGE) return null;
  return Promise.race([
    applyLanguage(language),
    new Promise((resolve) => setTimeout(resolve, START_WAIT_MS)),
  ]);
};
