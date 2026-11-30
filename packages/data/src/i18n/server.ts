import type { i18n } from "i18next";
import type { Language } from "../db/schema/app-shell/language";
import type { AnyTranslation, Namespace } from "./namespace";
import type {} from "./types";

import { createText } from "./create";
import { auth } from "./en/auth";
import { common } from "./en/common";
import { errors } from "./en/errors";
import { labels } from "./en/labels";
import { planText } from "./en/planText";
import { passText } from "./en/passText";
import { medicationText } from "./en/medicationText";
import esApp from "./es/text-es-app";
import esPublic from "./es/text-es-public";

export { translatedMessage } from "./messageText";

// Every language, in memory: for servers and tests, never the client bundle.

export const ENGLISH: readonly Namespace[] = [
  common,
  auth,
  errors,
  labels,
  planText,
  passText,
  medicationText,
];
export const TRANSLATIONS: Record<Exclude<Language, "en">, readonly AnyTranslation[]> = {
  es: [...esPublic, ...esApp],
};

/** A new instance in `language`, one per request or message: never share one that changes language. */
export const serverText = (language: Language, options: { throwOnMissing?: boolean } = {}): i18n => {
  const text = createText({ language, english: ENGLISH, ...options });
  for (const [lang, namespaces] of Object.entries(TRANSLATIONS))
    for (const { ns, text: entries } of namespaces) text.addResourceBundle(lang, ns, entries);
  return text;
};
