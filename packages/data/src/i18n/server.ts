import type { i18n } from "i18next";
import type { Language } from "../db/schema/app-shell/language";
import type { AnyTranslation, Namespace } from "./namespace";
import type {} from "./types";
import type { Words } from "./words";

import { createText } from "./create";
import { SOURCE_LANGUAGE } from "./namespace";
import { ENGLISH as ENGLISH_WORDS, wordsOf } from "./words";
import { auth } from "./en/auth";
import { common } from "./en/common";
import { errors } from "./en/errors";
import { labels } from "./en/labels";
import { planText } from "./en/planText";
import { passText } from "./en/passText";
import { medicationText } from "./en/medicationText";
import { conditionText } from "./en/conditionText";
import { vitalText } from "./en/vitalText";
import { nutritionText } from "./en/nutritionText";
import { visitText } from "./en/visitText";
import { careText } from "./en/careText";
import { shellText } from "./en/shellText";
import { importText } from "./en/importText";
import { tallyText } from "./en/tallyText";
import { findText } from "./en/findText";
import { entries } from "./en/entries";
import { events } from "./en/events";
import { todos } from "./en/todos";
import { tags } from "./en/tags";
import { medications } from "./en/medications";
import { frame } from "./en/frame";
import { shellPages } from "./en/shellPages";
import { providers } from "./en/providers";
import { profile } from "./en/profile";
import { settings } from "./en/settings";
import { medicationPages } from "./en/medicationPages";
import { jot } from "./en/jot";
import { timeline } from "./en/timeline";
import { entryPage } from "./en/entryPage";
import { entryMembers } from "./en/entryMembers";
import { timelineForms } from "./en/timelineForms";
import { planner } from "./en/planner";
import { members } from "./en/members";
import { search } from "./en/search";
import { booklet } from "./en/booklet";
import { entryWords } from "./en/entryWords";
import { entryShell } from "./en/entryShell";
import { carePeriods } from "./en/carePeriods";
import { periodShell } from "./en/periodShell";
import { providerParts } from "./en/providerParts";
import { providerShell } from "./en/providerShell";
import { profilePages } from "./en/profilePages";
import { medicationPrint } from "./en/medicationPrint";
import { timelineToday } from "./en/timelineToday";
import { todoPages } from "./en/todoPages";
import { groupSettings } from "./en/groupSettings";
import { setup } from "./en/setup";
import { connections } from "./en/connections";
import { scan } from "./en/scan";
import { groupPages } from "./en/groupPages";
import { accountSettings } from "./en/accountSettings";
import { visitPrepSheet } from "./en/visitPrepSheet";
import { jotHelp } from "./en/jotHelp";
import { entrySections } from "./en/entrySections";
import { timelineFilters } from "./en/timelineFilters";
import { problemReport } from "./en/problemReport";
import { connectPage } from "./en/connectPage";
import { publicForms } from "./en/publicForms";
import { bookletLogs } from "./en/bookletLogs";
import { emergencySheet } from "./en/emergencySheet";
import { joining } from "./en/joining";
import { consents } from "./en/consents";
import { marketing } from "./en/marketing";
import { emails } from "./en/emails";
import { calendar } from "./en/calendar";
import esApp from "./es/text-es-app";
import esPublic from "./es/text-es-public";
import esServer from "./es/serverOnly";

export { translatedMessage } from "./messageText";
/** The namespaces only servers read (no screen imports them): the emails' words. */
export { emails, calendar };

// Every language, in memory: for servers and tests, never the client bundle.

export const ENGLISH: readonly Namespace[] = [
  common,
  auth,
  errors,
  labels,
  planText,
  passText,
  medicationText,
  conditionText,
  vitalText,
  nutritionText,
  visitText,
  careText,
  shellText,
  importText,
  tallyText,
  findText,
  entries,
  events,
  todos,
  tags,
  medications,
  frame,
  shellPages,
  providers,
  profile,
  settings,
  medicationPages,
  jot,
  timeline,
  entryPage,
  entryMembers,
  timelineForms,
  planner,
  members,
  search,
  booklet,
  entryWords,
  entryShell,
  carePeriods,
  periodShell,
  providerParts,
  providerShell,
  profilePages,
  medicationPrint,
  timelineToday,
  todoPages,
  groupSettings,
  setup,
  connections,
  scan,
  groupPages,
  accountSettings,
  visitPrepSheet,
  jotHelp,
  entrySections,
  timelineFilters,
  problemReport,
  connectPage,
  publicForms,
  bookletLogs,
  emergencySheet,
  joining,
  consents,
  marketing,
  emails,
  calendar,
];
export const TRANSLATIONS: Record<Exclude<Language, "en">, readonly AnyTranslation[]> = {
  es: [...esPublic, ...esApp, ...esServer],
};

/** A new instance in `language`, one per request or message: never share one that changes language. */
export const serverText = (language: Language, options: { throwOnMissing?: boolean } = {}): i18n => {
  const text = createText({ language, english: ENGLISH, ...options });
  for (const [lang, namespaces] of Object.entries(TRANSLATIONS))
    for (const { ns, text: entries } of namespaces) text.addResourceBundle(lang, ns, entries);
  return text;
};

/** A builder's words in a member's saved `language` (none is English), for text a server writes for them. */
export const serverWords = (language: Language | null | undefined): Words =>
  !language || language === SOURCE_LANGUAGE ? ENGLISH_WORDS : wordsOf(serverText(language), language);
