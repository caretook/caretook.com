// The catalogs (@caretook/data/i18n), client-safe. Here rather than in a
// package of their own because every server package and the web app already
// import @caretook/data, and data itself writes calendar text: a package
// would depend on this one's language list while this one depended on it.
// Screens import the English namespaces they use; a translation is a lazy
// chunk (`loadTranslations`); servers import @caretook/data/i18n/server.
import type { Language } from "../db/schema/app-shell/language";
import type { AnyTranslation } from "./namespace";

export { createText } from "./create";
export { auth } from "./en/auth";
export { common } from "./en/common";
export { messageKey } from "./messageKey";
export { translatedMessage } from "./messageText";
export { planText } from "./en/planText";
export { passText } from "./en/passText";
export { medicationText } from "./en/medicationText";
export { labelWords } from "./labelWords";
export type { LabelMap } from "./labelWords";
export { ENGLISH, listWords, wordsOf } from "./words";
export type { Words } from "./words";
export { defineNamespace, localeOf, SOURCE_LANGUAGE } from "./namespace";
export type { CatalogName, Catalogs } from "./types";
export type { AnyTranslation, Namespace, Review, Text, Translated, Translation } from "./namespace";

/** The namespaces that load together. */
export type TextGroup = "public" | "app";

const LOADERS: Record<
  Exclude<Language, "en">,
  Record<TextGroup, () => Promise<{ default: readonly AnyTranslation[] }>>
> = {
  es: { public: () => import("./es/text-es-public"), app: () => import("./es/text-es-app") },
};

/** One group's translations, from their chunk. English needs none: it comes with the screens. */
export const loadTranslations = async (
  language: Language,
  group: TextGroup,
): Promise<readonly AnyTranslation[]> =>
  language === "en" ? [] : (await LOADERS[language][group]()).default;
