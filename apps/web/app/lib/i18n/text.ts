// The text in use: on the device one i18next instance, which changes language
// in place; on the server one per request (.server/text.ts).
import type { i18n, TFunction } from "i18next";
import type { AnyTranslation, CatalogName, Namespace, TranslateMessage } from "@caretook/data/i18n";

import { DEFAULT_LANGUAGE, parseLanguage, type Language } from "@caretook/data/language";
import { common, createText, SOURCE_LANGUAGE } from "@caretook/data/i18n";

/**
 * The device's instance. It starts in English with the words every screen
 * shares; a screen's own English registers as it loads (`register`). A missing
 * key throws in development and tests. The server never changes it.
 */
export const deviceText: i18n = createText({
  language: SOURCE_LANGUAGE,
  english: [common],
  throwOnMissing: !import.meta.env.PROD,
});

/** A namespace as a screen imports it: its name is one `t` knows the keys of. */
export type English<N extends CatalogName> = Namespace<N>;

/** The request's instance while the server renders one; set by .server/text.ts, nothing on the device. */
let requestText: () => i18n | undefined = () => undefined;
export const readRequestText = (read: typeof requestText) => {
  requestText = read;
};

/** The instance this code runs under: the request's on the server, else the device's. */
export const activeText = (): i18n => requestText() ?? deviceText;

/** The language this code's words are in (for a component, `useLanguage`). */
export const activeLanguage = (): Language => parseLanguage(activeText().language) ?? DEFAULT_LANGUAGE;

/**
 * Finds a schema's or a service's message in another language's words, for
 * `errorText.ts`. It comes with that language's chunk (`addTranslation`), or on
 * the server from .server/text.ts; until then messages stay English. Here
 * because the entry sets it and shouldn't load `errorText.ts`.
 */
export let translateMessage: TranslateMessage | undefined;
export const setTranslateMessage = (translate: TranslateMessage) => {
  translateMessage = translate;
};

/** Adds a namespace's text, once. English unless told: it ships with the screen that imports it. */
export const register = (
  text: i18n,
  { ns, text: entries }: Pick<Namespace, "ns" | "text">,
  language: Language = SOURCE_LANGUAGE,
) => {
  if (!text.hasResourceBundle(language, ns)) text.addResourceBundle(language, ns, entries);
};

/** Adds a namespace's translation to the device's text, once, with what it brings of its own. */
export const addTranslation = (language: Language, translation: AnyTranslation) => {
  register(deviceText, translation, language);
  if (translation.english) register(deviceText, translation.english);
  translateMessage ??= translation.translate;
};

/**
 * A namespace's `t`, in the language in use now, for code that isn't a
 * component (a route's `meta`, an action). What it returns doesn't follow a
 * later switch: call it where the words are shown.
 */
export const textOf = <N extends CatalogName>(english: English<N>): TFunction<N> => {
  const text = activeText();
  register(text, english);
  return text.getFixedT(null, english.ns);
};
