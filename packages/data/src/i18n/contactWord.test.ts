import type { Text } from "./namespace";

import { describe, expect, it } from "vitest";
import { ENGLISH, TRANSLATIONS } from "./server";

// The group's list is Contacts, and everyone in it a contact: no word on screen calls them a provider
// (the code still does). The words that mean something else are allowed by key, each with its reason.

const WORDS: Record<string, RegExp> = {
  en: /provider/i,
  es: /proveedor|profesional/i,
};

/** "Profesional clínico": a clinician, one kind of contact. */
const CLINICIAN = "a clinician's kind";

const ALLOWED: Record<string, Record<string, string>> = {
  en: {
    "consents:calendarDetails": "a calendar provider: the company whose calendar the member uses",
  },
  es: {
    "consents:calendarDetails": "a calendar provider: the company whose calendar the member uses",
    "errors:device.newPrescriber": "who prescribes: a clinician",
    "errors:codes.medicationService.badPrescriber": CLINICIAN,
    "errors:validation.choosePrescriber": CLINICIAN,
    "labels:providerType.clinician": CLINICIAN,
    "labels:providerTypes.clinician": CLINICIAN,
    "medications:providers.prescriber.hint": CLINICIAN,
    "medications:providers.prescriber.none": CLINICIAN,
    "providers:directory.noMatch.clinician": CLINICIAN,
    "providers:directory.none.clinician": CLINICIAN,
  },
};

/** Every entry by its namespace and dotted key. */
const flat = (text: Text, prefix: string): [string, string][] =>
  Object.entries(text).flatMap(([key, value]) =>
    typeof value === "string" ? [[prefix + key, value] as [string, string]] : flat(value, `${prefix}${key}.`),
  );

/** What a person reads: a placeholder's name isn't. */
const shown = (value: string) => value.replace(/\{\{[^}]*\}\}/g, "");

const catalogs = { en: ENGLISH, ...TRANSLATIONS };

describe.each(Object.entries(catalogs))("the word for the list, in %s", (language, namespaces) => {
  const word = WORDS[language];
  const allowed = ALLOWED[language] ?? {};

  it("is contact, but for the allowed keys, each of which still needs its place", () => {
    if (!word) throw new Error(`Add the old word in ${language}`);
    const found = namespaces
      .flatMap((n) => flat(n.text, `${n.ns}:`))
      .filter(([, value]) => word.test(shown(value)))
      .map(([key]) => key);
    expect(found.sort()).toEqual(Object.keys(allowed).sort());
  });
});
