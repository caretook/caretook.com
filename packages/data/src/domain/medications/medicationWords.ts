import type { MedicationForm } from "../../db/schema/medications/medication";

import { vocabularyWord } from "../assistant/quickEntryVocabulary";
import { trimEndChars } from "../core/trimChars";

// The words that name a medication's strength and form, typed or printed: Jot's
// new medications and the label scan read them through here. English only.

export type Word = { raw: string; lower: string; w: string };

/** The punctuation dropped from a word's end. */
const CLOSING = `)"'”’].,!?:;`;

export const wordsIn = (text: string): Word[] =>
  text
    .split(/\s+/)
    .filter(Boolean)
    .map((raw) => ({
      raw,
      lower: trimEndChars(raw.toLowerCase().replace(/^[("'“‘[]+/, ""), CLOSING),
      w: vocabularyWord(raw),
    }));

/** The words left off the front of a name. */
export const LEADING = new Set(["a", "an", "the"]);

/** Words as typed, without the punctuation around them. */
export const joinRaw = (words: readonly Word[]) =>
  words
    .map((w) => w.raw)
    .join(" ")
    .replace(/^[\s,;:\-–]+|[\s,;:\-–]+$/g, "");

export const capitalize = (text: string) => (text ? text[0]!.toUpperCase() + text.slice(1) : text);

export const STRENGTH_UNITS = "mg|mcg|µg|ug|g|gm|ml|mls|units?|unidad(?:es)?|iu|ui|meq|%";
/** A unit, maybe per volume: "mg", "units/ml", "mg/5ml". */
const UNIT = `(?:${STRENGTH_UNITS})(?:/\\d*(?:ml|l))?`;
const STRENGTH_UNIT = new RegExp(`^${UNIT}$`);
const JOINED_STRENGTH = new RegExp(`^(\\d+(?:\\.\\d+)?)(${UNIT})$`);
const NUMBER = /^\d+(?:\.\d+)?$/;

export const UNIT_TEXT: Record<string, string> = {
  ml: "mL",
  mls: "mL",
  l: "L",
  ug: "mcg",
  µg: "mcg",
  gm: "g",
  unit: "units",
  iu: "IU",
  // As Spanish writes it: "unidades internacionales".
  ui: "IU",
  unidad: "units",
  unidades: "units",
  meq: "mEq",
};
/** "10" "mg" → "10 mg"; "100" "units/ml" → "100 units/mL". */
export const strengthText = (n: string, unit: string) => {
  const text = unit
    .split("/")
    .map((u) => u.replace(/^(\d*)([a-zµ]+)$/, (_, k: string, b: string) => k + (UNIT_TEXT[b] ?? b)))
    .join("/");
  return text === "%" ? `${n}%` : `${n} ${text}`;
};

/** Words that say a medication's form, as the form's select has them. */
export const FORM_WORDS: Record<string, MedicationForm> = {
  tablet: "tablet",
  tablets: "tablet",
  tab: "tablet",
  tabs: "tablet",
  pill: "tablet",
  pills: "tablet",
  capsule: "capsule",
  capsules: "capsule",
  cap: "capsule",
  caps: "capsule",
  liquid: "liquid",
  solution: "liquid",
  syrup: "liquid",
  suspension: "liquid",
  injection: "injection",
  injections: "injection",
  injectable: "injection",
  shot: "injection",
  shots: "injection",
  patch: "patch",
  patches: "patch",
  inhaler: "inhaler",
  inhalers: "inhaler",
  drops: "drops",
  cream: "cream",
  gel: "cream",
  ointment: "ointment",
  spray: "spray",
  powder: "powder",
};

export type MedicationParts = {
  name: string;
  strength: string | null;
  form: MedicationForm | null;
  /** What follows the name and is neither: directions, when typed. */
  rest: string;
};

/** "lisinopril 10 mg tablet once daily" in its parts, at any length. */
export const medicationParts = (words: readonly Word[]): MedicationParts => {
  const taken = new Set<number>();
  let strength: string | null = null;
  let form: MedicationForm | null = null;
  words.forEach((word, i) => {
    if (taken.has(i)) return;
    const joined = JOINED_STRENGTH.exec(word.lower);
    if (!strength && joined) {
      strength = strengthText(joined[1]!, joined[2]!);
      taken.add(i);
    } else if (!strength && NUMBER.test(word.lower) && STRENGTH_UNIT.test(words[i + 1]?.lower ?? "")) {
      strength = strengthText(word.lower, words[i + 1]!.lower);
      taken.add(i).add(i + 1);
    } else if (!form && FORM_WORDS[word.lower] && i > 0) {
      form = FORM_WORDS[word.lower]!;
      taken.add(i);
    }
  });
  const first = Math.min(words.length, ...taken);
  const name = joinRaw(words.slice(0, first).filter((w, i) => i > 0 || !LEADING.has(w.w)));
  const rest = joinRaw(words.filter((_, i) => i > first && !taken.has(i)));
  return { name: capitalize(name), strength, form, rest };
};
