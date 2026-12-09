// The device's language: what it starts in, and how a choice is kept and applied.
// @caretook/data/language, not the schema's index: the entry loads this, and the
// index would bring its whole graph into the startup chunks (scripts/build/chunks.mjs).
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_COOKIE,
  languageFromCookies,
  resolveLanguage,
  type Language,
} from "@caretook/data/language";
import { pageAt } from "../../routes/marketing/site/pages";
import { loadTranslations, type TextGroup } from "@caretook/data/i18n";
import { addTranslation, deviceText } from "./text";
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

/** Every group of a language's text: what the app's pages need. */
const GROUPS: readonly TextGroup[] = ["public", "app"];

/**
 * The text a page needs: the app's pages, and those that lead into it, need it
 * all (by URL what `routeKind` in scripts/build/chunks.mjs says by file).
 */
export const groupsOf = (pathname: string) =>
  /^\/(app|admin|dev|invite|join)(\/|$)/.test(pathname) ? GROUPS : GROUPS.slice(0, 1);

/** What the page on screen needs. */
export const pageGroups = () => groupsOf(globalThis.location?.pathname ?? "");

/** The language asked for last: text that arrives late doesn't undo a newer choice. */
export let wanted: Language = DEFAULT_LANGUAGE;

/** What the app opens in: the language asked for, or the one on screen if that failed. */
let opensIn: Language = DEFAULT_LANGUAGE;

/** The language whose text is all here, English's being with its screens. */
let complete: Language = DEFAULT_LANGUAGE;

/** How many entries into the app are waiting for its text. */
let entering = 0;

const load = async (language: Language, groups: readonly TextGroup[]) => {
  const texts = await loadingText(() =>
    Promise.all(groups.map((group) => loadTranslations(language, group))),
  );
  for (const translation of texts.flat()) addTranslation(language, translation);
  if (groups === GROUPS) complete = language;
};

/**
 * Shows the page in `language`, once the text it needs is here. True when it
 * does; false when the text couldn't be fetched (the page stays as it was) or a
 * newer choice came first.
 */
export const applyLanguage = async (language: Language, groups = GROUPS): Promise<boolean> => {
  wanted = opensIn = language;
  try {
    await load(language, groups);
    // A page of the app may have opened meanwhile, which needs more.
    if (wanted === language) await load(language, entering ? GROUPS : pageGroups());
  } catch (e) {
    console.warn("Couldn't load the language's text", e);
    if (wanted === language) opensIn = deviceText.language as Language;
    return false;
  }
  if (wanted !== language) return false;
  opensIn = language;
  if (deviceText.language !== language) await deviceText.changeLanguage(language);
  return true;
};

/** Waits for the language's text, START_WAIT_MS at most: then a page of the app opens in English. */
const startIn = async (language: Language, groups = GROUPS) => {
  if (groups === GROUPS) entering++;
  const applied = applyLanguage(language, groups).finally(() => groups === GROUPS && entering--);
  const shown = await Promise.race([
    applied,
    new Promise<void>((resolve) => setTimeout(resolve, START_WAIT_MS)),
  ]);
  if (shown || wanted !== language || groups !== GROUPS) return;
  // The text still shows when it comes (`wanted`).
  await deviceText.changeLanguage(DEFAULT_LANGUAGE);
};

/**
 * The app's text, before a page of the app shows in a language whose signed-out
 * text alone may be here: its loaders wait for this. English waits for nothing,
 * nor does an app page that has opened in it because the text was late.
 */
export const enterApp = async () => {
  if (opensIn === DEFAULT_LANGUAGE || opensIn === complete) return;
  if (deviceText.language !== DEFAULT_LANGUAGE || pageGroups() !== GROUPS) await startIn(opensIn);
};

/**
 * The language of the translated public page at the address (`/es/about`), or
 * null on any other page: a shared page the server rendered in the device's
 * language (`/sign-in`, `/app/…`) is not one, and needs no other text.
 */
const pageLanguage = (): Language | null => pageAt(globalThis.location?.pathname ?? "")?.language ?? null;

/** The signed-out text of each language a page has asked for, loading or here. */
const pageTexts = new Map<Language, Promise<void>>();

/**
 * A page's own words in its language when that isn't the device's (a
 * translated public page's forms say their messages in the page's language):
 * the language's signed-out text, the device staying in its own. Once each;
 * a failed load is tried again next time. English is always here.
 */
export const pageText = (language: Language): Promise<void> => {
  if (language === DEFAULT_LANGUAGE) return Promise.resolve();
  let loading = pageTexts.get(language);
  if (!loading) {
    loading = load(language, GROUPS.slice(0, 1)).catch((e: unknown) => {
      pageTexts.delete(language);
      throw e;
    });
    pageTexts.set(language, loading);
  }
  return loading;
};

/** An `/es/` page's text on a device of another language, START_WAIT_MS at most: the page renders as the server did. */
const startPage = (language: Language) =>
  Promise.race([
    pageText(language).catch((e: unknown) => console.warn("Couldn't load the page's text", e)),
    new Promise<void>((resolve) => setTimeout(resolve, START_WAIT_MS)),
  ]);

/**
 * The device's start, before the first render: its language's text is loaded
 * first, so the page doesn't flash English, and so is an `/es/…` page's in
 * its own, only on that address. English on an English page loads nothing and needs no
 * wait: null.
 */
export const startLanguage = (inputs: DeviceInputs = readDevice()): Promise<unknown> | null => {
  const language = deviceLanguage(inputs);
  const page = pageLanguage();
  const starts = [
    language === DEFAULT_LANGUAGE ? null : startIn(language, pageGroups()),
    page && page !== DEFAULT_LANGUAGE && page !== language ? startPage(page) : null,
  ].filter((start) => start !== null);
  return starts.length ? Promise.all(starts) : null;
};
