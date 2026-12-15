import type { DoseStatus } from "../../db/schema/medications/medication";

import { spelledNumber } from "./quickEntryNumberWords";

// Everyday wordings for a dose that need a medication named beside them: "had her metformin", "the
// latanoprost drops are in", "please record a dose of donepezil". Unlike the dose verbs ("gave", "took"),
// none of these says a dose on its own ("had a good day", "Dad's got a cough"), so the parser asks for them
// only once a known medication is named in the part, and passes where its words are.

/**
 * The units of a dose's amount: "2 tablets", "500 mg", "10 mils", "2 gtts", "two inhalations". The parser's
 * amount reader and the wordings here read the one list.
 */
export const AMOUNT_UNITS =
  /^(tablets?|tabs?|capsules?|caps?|pills?|mg|mcg|g|ml|mls|mils|cc|milligrams?|micrograms?|grams?|millilit(?:er|re)s?|units?|puffs?|drops?|gtts?|patch(es)?|sprays?|teaspoons?|tsp|tablespoons?|tbsp|sachets?|doses?|inhalations?)$/;

/**
 * Who a dose said with "had" or "got" went to, compared with the apostrophe removed: "she's had", "mom had",
 * "the client has had".
 */
export const COMPLETION_SUBJECTS: ReadonlySet<string> = new Set([
  ...["she", "he", "they", "i", "we", "shes", "hes", "theyve", "ive", "weve", "shed", "hed", "theyd"],
  ...["mom", "dad", "pt", "patient", "client", "resident", "the", "has", "have"],
]);

/** What a wording says, the words it used and whether a negation before it says the dose was skipped. */
export type DoseWording = { status: DoseStatus; used: number[]; negatable: boolean };

/** Verbs said before the medication, or ending the part after it: "had her metformin", "metformin she had". */
const GETTING = new Map<string, { negatable: boolean }>([
  ["had", { negatable: true }],
  ["got", { negatable: true }],
  ["received", { negatable: true }],
  // "haven't charted the metformin" says nothing of the dose, only of the record.
  ["charted", { negatable: false }],
]);

/** The getting verbs: "had", "got", "received", "charted". */
export const GETTING_WORDS: ReadonlySet<string> = new Set(GETTING.keys());

/** Words after the medication that say it went down: "lactulose is in", "Mom's Lasix is done". */
const WENT_IN: readonly (readonly string[])[] = [
  ["went", "in"],
  ["is", "in"],
  ["are", "in"],
  ["is", "done"],
];
/** The words after "is" in `WENT_IN`, which a medication's "'s" may say the "is" of: "Lisinopril's in". */
export const IS_IN: ReadonlySet<string> = new Set(["in", "done"]);

/** Helpers just before a getting verb that belong to it: "she's had", "has just had". */
const GETTING_HELPERS = new Set([
  "has",
  "have",
  "she's",
  "he's",
  "i've",
  "we've",
  "they've",
  "just",
  "already",
]);
/** Words just before "record" that belong to the request: "please record", "I am recording". */
const RECORDING_LEADS = new Set(["please", "i", "am", "i'm", "im", "just"]);

/** The run of `lead` words just before `at`, nearest last. */
const leading = (words: readonly string[], at: number, lead: ReadonlySet<string>) => {
  let k = at;
  while (k > 0 && lead.has(words[k - 1]!)) k--;
  return Array.from({ length: at - k }, (_, d) => k + d);
};

/** Words opening a request to record one: "record a dose of donepezil", "I am recording one dose of …". */
const RECORDING = new Set(["record", "recording", "recorded"]);
const ONE_DOSE = new Set(["a", "one"]);

/** "that was my wife's lactulose", "that's mom's tylenol". */
const THAT_WAS: readonly (readonly string[])[] = [["that", "was"], ["that's"], ["thats"]];

/** Words that may stand between a wording and the medication after it: whose it is and how much. */
const DETERMINERS = new Set([
  "her",
  "his",
  "the",
  "a",
  "an",
  "my",
  "their",
  "your",
  "our",
  "this",
  "that",
  "some",
]);
const AMOUNT_WORDS = new Set(["half", "of", "x", "single", "whole", "full", "usual", "and"]);
/** Words ending in 's that say who someone is, not whose: "she's", "that's". */
const CONTRACTIONS = new Set([
  "it's",
  "that's",
  "thats",
  "there's",
  "she's",
  "he's",
  "what's",
  "who's",
  "here's",
]);
const possessive = (w: string) => /^[a-z]+['’]s$/.test(w) && !CONTRACTIONS.has(w.replace("’", "'"));

/**
 * Who may stand between the medication and a getting verb ending the part, with its helpers: "metformin
 * she's had", "lisinopril she has just had".
 */
const subjectOrHelper = (w: string) =>
  COMPLETION_SUBJECTS.has(w.replace(/['’]/g, "")) || ["been", "was", "just", "already"].includes(w);
/** Words after a getting verb that ends the part: "metformin, she had it". */
const AFTER_GETTING = new Set(["it", "them", "already", "now", "too", "earlier"]);

/** Words between the medication and its "is in": "the latanoprost drops are in", "her lasix dose is done". */
const MEDICATION_NOUNS = new Set([
  "drops",
  "drop",
  "dose",
  "doses",
  "tablet",
  "tablets",
  "tab",
  "tabs",
  "pill",
]);
/** Words that may follow "is in" or "is done", besides an amount (else it may be where, "is in the cupboard"). */
const AFTER_IN = new Set([
  ...["now", "already", "too", "also", "at", "with", "and", "so", "by", "around", "about", "for"],
  ...["this", "last", "yesterday", "today", "tonight", "earlier", "then", "ok", "okay", "fine"],
  ...["both", "each", "thanks", "thank"],
]);

/**
 * Words just after a medication a getting verb names that make it something else than a dose: "got her
 * metformin refill", "received the lisinopril from the pharmacy", "had a lasix reaction", "had the drops all
 * ready".
 */
const NOT_A_DOSE_AFTER = new Set([
  ...["refill", "refills", "prescription", "prescriptions", "rx", "script", "scripts", "from", "order"],
  ...["ordered", "delivered", "delivery", "pharmacy", "bottle", "bottles", "box", "packet", "pack", "supply"],
  ...["side", "reaction", "reactions", "allergy", "level", "levels", "question", "questions", "changed"],
  ...["out", "back", "ready", "refilled", "filled", "picked"],
]);

/** Words before a wording that make it unsure, a plan or a condition: "should have had", "if she got". */
const UNSURE_BEFORE = new Set([
  ...["should", "would", "could", "might", "may", "must", "will", "shall", "gonna", "if", "whether"],
  ...["unless", "hopefully", "maybe", "probably"],
]);

/** The end of a run of amount words from `i`: digits, a spelled number, a unit. */
const amountEnd = (words: readonly string[], i: number) => {
  const w = words[i] ?? "";
  if (/^\d/.test(w) || AMOUNT_WORDS.has(w) || AMOUNT_UNITS.test(w)) return i + 1;
  const spelled = spelledNumber(words, i);
  return spelled ? i + spelled.length : i;
};

/**
 * Where the medication after a wording begins, from `from` past whose it is and how much ("her", "mom's",
 * "half a tablet of"), and the words passed that say whose ("her", "mom's", "of the"); else undefined.
 */
const medicationAfter = (words: readonly string[], from: number, medication: ReadonlySet<number>) => {
  const passed: number[] = [];
  let k = from;
  while (k < words.length && !medication.has(k)) {
    const w = words[k]!;
    const next = words[k + 1] ?? "";
    // "her", "mom's", "of the": whose it is, the wording's; "a" may be the amount's ("half a tablet").
    if (w === "a") k++;
    else if (DETERMINERS.has(w) || possessive(w)) passed.push(k++);
    else if (w === "of" && (medication.has(k + 1) || DETERMINERS.has(next) || possessive(next)))
      passed.push(k++);
    else {
      const end = amountEnd(words, k);
      if (end === k) return undefined;
      k = end;
    }
  }
  return medication.has(k) ? { at: k, passed } : undefined;
};

/** The last word of the medication run starting at `at`. */
const medicationEnd = (at: number, medication: ReadonlySet<number>) => {
  let k = at;
  while (medication.has(k + 1)) k++;
  return k;
};

/** Whether a wording at `at` is unsure or a plan by the words just before it: "should have had". */
const unsureAt = (words: readonly string[], at: number) =>
  words.slice(Math.max(0, at - 3), at).some((w) => UNSURE_BEFORE.has(w) || /['’]ll$/.test(w));

const startsWith = (words: readonly string[], at: number, phrase: readonly string[]) =>
  phrase.every((p, k) => words[at + k] === p);

/**
 * The dose a wording in `words` says of the medication at `medicationAt` (its words' indices): the status,
 * the words it used (the wording and whose it is, never an amount) and whether a negation before it skips
 * the dose. Nothing when no medication is given, or no wording fits it.
 */
export const doseWording = (
  words: readonly string[],
  medicationAt: readonly number[],
): DoseWording | undefined => {
  if (!medicationAt.length) return undefined;
  const medication = new Set(medicationAt);
  for (let i = 0; i < words.length; i++) {
    if (medication.has(i) || unsureAt(words, i)) continue;
    const w = words[i]!;

    const getting = GETTING.get(w);
    if (getting) {
      const used = [...leading(words, i, GETTING_HELPERS), i];
      const after = medicationAfter(words, i + 1, medication);
      const end = medicationEnd(after?.at ?? 0, medication);
      if (after && !words.slice(end + 1, end + 3).some((x) => NOT_A_DOSE_AFTER.has(x))) {
        return { status: "given", used: [...used, ...after.passed], negatable: getting.negatable };
      }
      // "metformin she's had", "lisinopril, she had it": the verb ends the part.
      let k = i - 1;
      while (k >= 0 && !medication.has(k) && subjectOrHelper(words[k]!)) k--;
      const ends = words.slice(i + 1).every((x) => AFTER_GETTING.has(x));
      if (k >= 0 && medication.has(k) && ends) return { status: "given", used, negatable: getting.negatable };
    }

    // "Lisinopril's in": the tokenizer keeps "lisinopril's" one word, its "'s" the "is".
    const contracted = IS_IN.has(w) && medication.has(i - 1) && /['’]s$/.test(words[i - 1]!);
    const wentIn = contracted ? [w] : WENT_IN.find((phrase) => startsWith(words, i, phrase));
    if (wentIn) {
      let k = i - 1;
      while (k >= 0 && !medication.has(k) && MEDICATION_NOUNS.has(words[k]!)) k--;
      const next = words[i + wentIn.length];
      const amount = amountEnd(words, i + wentIn.length) > i + wentIn.length;
      if (k >= 0 && medication.has(k) && (next === undefined || AFTER_IN.has(next) || amount)) {
        // "Mom's Lasix is done", "the latanoprost drops are in": whose it is and the drops are the wording's.
        let start = k;
        while (medication.has(start - 1)) start--;
        const owner = possessive(words[start - 1] ?? "") ? [start - 1] : [];
        const nouns = Array.from({ length: i - k - 1 }, (_, d) => k + 1 + d);
        return {
          status: "given",
          used: [...owner, ...nouns, ...wentIn.map((_, d) => i + d)],
          negatable: false,
        };
      }
    }

    if (RECORDING.has(w)) {
      const one = ONE_DOSE.has(words[i + 1] ?? "") ? 1 : 0;
      if (/^doses?$/.test(words[i + 1 + one] ?? "") && words[i + 2 + one] === "of") {
        const after = medicationAfter(words, i + 3 + one, medication);
        if (after) {
          const used = Array.from({ length: 3 + one }, (_, d) => i + d);
          return {
            status: "given",
            used: [...leading(words, i, RECORDING_LEADS), ...used, ...after.passed],
            negatable: false,
          };
        }
      }
    }

    const that = THAT_WAS.find((phrase) => startsWith(words, i, phrase));
    if (that) {
      const after = medicationAfter(words, i + that.length, medication);
      if (after && medicationEnd(after.at, medication) === words.length - 1) {
        const used = that.map((_, d) => i + d);
        return { status: "given", used: [...used, ...after.passed], negatable: false };
      }
    }
  }
  return undefined;
};
