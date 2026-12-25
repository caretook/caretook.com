import type { MedicationForm } from "../../../db/schema/medications/medication";

import { en } from "./en";
import { es } from "./es";

/** The names of the word lists every language gives. */
const LISTS = [
  "verbs",
  "directionsHead",
  "counts",
  "useBy",
  "clock",
  "often",
  "genericWord",
  "genericFor",
  "compareTo",
  "brand",
  "brandName",
  "quantity",
  "quantityDone",
  "rx",
  "numberWord",
  "refill",
  "refillNot",
  "refillNone",
  "refillLetterO",
  "refillOf",
  "refillNoneBefore",
  "refillLetterOBefore",
  "refillMore",
  "months",
  "filled",
  "notFilled",
  "prescriberWords",
  "pharmacyWords",
  "prescriberHead",
  "doctorTitle",
  "pharmacy",
  "sentence",
  "otherLine",
  "hold",
  "holdDate",
  "rowWords",
  "rangeJoin",
  "midStart",
  "needsMore",
  "doseOf",
  "wordCounts",
  "spans",
  "every",
  "counted",
  "joins",
  "bareJoin",
  "some",
  "timesWord",
  "everyWord",
  "rangeAfterEvery",
  "rangeWord",
  "whenWord",
  "whenBefore",
  "dayPart",
  "onlyHere",
  "nameStop",
  "directions",
] as const;

/**
 * A language's words for the scan's rules: one file per language (`en.ts`, `es.ts`), the same named lists in each.
 * The rules are one set, by shape; which words they know is what is handed in (`joinWords`).
 */
export type ScanWords = Record<(typeof LISTS)[number], readonly string[]> & {
  forms: Readonly<Record<string, MedicationForm>>;
};

/** Several languages' lists as one, each list in the order given. */
export const joinWords = (lists: readonly ScanWords[]): ScanWords => {
  const joined = {} as Record<(typeof LISTS)[number], readonly string[]>;
  for (const name of LISTS) joined[name] = lists.flatMap((one) => one[name]);
  const forms: Record<string, MedicationForm> = {};
  for (const one of lists) Object.assign(forms, one.forms);
  return { ...joined, forms };
};

/** A list as a pattern's alternatives; an empty one matches nothing. */
export const anyOf = (list: readonly string[]) => (list.length ? list.join("|") : "(?!)");

export { en, es };
/** A language a scan has words for. */
export type ScanLanguage = "en" | "es";
const WORDS: Record<ScanLanguage, ScanWords> = { en, es };
/** Every language, in the order their words are joined. */
export const SCAN_LANGUAGES: readonly ScanLanguage[] = ["en", "es"];
/** These languages' words as one. */
export const wordsFor = (languages: readonly ScanLanguage[]) => joinWords(languages.map((one) => WORDS[one]));
/** Every language's words: what a reader that takes no setting reads by. */
export const ALL_WORDS = wordsFor(SCAN_LANGUAGES);
/**
 * The languages a scan reads in, by the person's language setting and nothing else: English alone for English; for
 * Spanish, Spanish and English, since most labels, lists and reports here are in English. Never guessed from what is
 * scanned.
 */
export const scanLanguagesFor = (setting: string | undefined): readonly ScanLanguage[] =>
  setting?.toLowerCase().startsWith("es") ? ["es", "en"] : ["en"];
