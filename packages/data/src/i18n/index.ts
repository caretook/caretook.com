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
export { planText } from "./en/planText";
export { passText } from "./en/passText";
export { medicationText } from "./en/medicationText";
export { conditionText } from "./en/conditionText";
export { vitalText } from "./en/vitalText";
export { nutritionText } from "./en/nutritionText";
export { visitText } from "./en/visitText";
export { careText } from "./en/careText";
export { shellText } from "./en/shellText";
export { importText } from "./en/importText";
export { tallyText } from "./en/tallyText";
export { findText } from "./en/findText";
export { entries } from "./en/entries";
export { events } from "./en/events";
export { todos } from "./en/todos";
export { tags } from "./en/tags";
export { medications } from "./en/medications";
export { frame } from "./en/frame";
export { shellPages } from "./en/shellPages";
export { providers } from "./en/providers";
export { profile } from "./en/profile";
export { settings } from "./en/settings";
export { medicationPages } from "./en/medicationPages";
export { jot } from "./en/jot";
export { timeline } from "./en/timeline";
export { entryPage } from "./en/entryPage";
export { entryMembers } from "./en/entryMembers";
export { timelineForms } from "./en/timelineForms";
export { planner } from "./en/planner";
export { members } from "./en/members";
export { search } from "./en/search";
export { booklet } from "./en/booklet";
export { entryWords } from "./en/entryWords";
export { entryShell } from "./en/entryShell";
export { carePeriods } from "./en/carePeriods";
export { periodShell } from "./en/periodShell";
export { providerParts } from "./en/providerParts";
export { providerShell } from "./en/providerShell";
export { profilePages } from "./en/profilePages";
export { medicationPrint } from "./en/medicationPrint";
export { timelineToday } from "./en/timelineToday";
export { todoPages } from "./en/todoPages";
export { groupSettings } from "./en/groupSettings";
export { setup } from "./en/setup";
export { connections } from "./en/connections";
export { scan } from "./en/scan";
export { groupPages } from "./en/groupPages";
export { accountSettings } from "./en/accountSettings";
export { visitPrepSheet } from "./en/visitPrepSheet";
export { jotHelp } from "./en/jotHelp";
export { entrySections } from "./en/entrySections";
export { timelineFilters } from "./en/timelineFilters";
export { problemReport } from "./en/problemReport";
export { connectPage } from "./en/connectPage";
export { publicForms } from "./en/publicForms";
export { bookletLogs } from "./en/bookletLogs";
export { emergencySheet } from "./en/emergencySheet";
export { joining } from "./en/joining";
export { consents } from "./en/consents";
export { marketing } from "./en/marketing";
export { emails } from "./en/emails";
export { calendar } from "./en/calendar";
export { labelWords } from "./labelWords";
export type { LabelMap } from "./labelWords";
export { ENGLISH, listWords, wordsOf } from "./words";
export type { Words } from "./words";
export { plainLimit } from "./plainLimit";
export { defineNamespace, localeOf, SOURCE_LANGUAGE } from "./namespace";
export type { TranslateMessage } from "./messageText";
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
