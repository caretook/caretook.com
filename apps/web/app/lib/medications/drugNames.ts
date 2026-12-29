import type { DrugNames } from "@caretook/data/domain";

import { drugNames, SUPPLEMENT_NAMES } from "@caretook/data/domain";
import { useSyncExternalStore } from "react";
import { errorKind } from "~/lib/scan/errorKind";
import url from "./data/drugNames.txt?url";
import { MEDICATION_NAMES, MEDICATION_SHORT_NAMES } from "./medicationNameList";

// The long list of medicine names (scripts/data/buildDrugNames.mjs): a file of
// its own, asked for once the app is idle (`DrugNameLoader`). Until it's here,
// and if it can't be had, the short list stands in.

export type MedicationNameLists = {
  /** To suggest from: the short list, then the long one's names it doesn't have. */
  suggested: readonly string[];
  /** To suggest as an ingredient: single substances, never a brand or a combination. */
  ingredients: readonly string[];
  /** To match a printed name with. */
  names: DrugNames;
};

/** On the short list, and more than one substance though no hyphen says so. */
const MIXED = new Set(["Calcium with vitamin D", "Multivitamin"]);
const generic = (entry: string) => entry.replace(/\s*\(.*$/, "");
/** As an ingredient line writes a medicine's name: "acetaminophen", but "L-..." and "DNA..." as they are. */
const small = (name: string) => (/^\p{Lu}\p{Ll}/u.test(name) ? name[0]!.toLowerCase() + name.slice(1) : name);

/** The supplements ("Magnesium" before "magnesium oxide"), the short list's substances, then the long list's; a name in two is spelled as a supplement. */
function ingredientNames(substances: readonly string[]): string[] {
  const supplements = new Map(SUPPLEMENT_NAMES.map((name) => [name.toLowerCase(), name]));
  const short = MEDICATION_NAMES.map(generic).filter((name) => !name.includes("-") && !MIXED.has(name));
  const spelled = (name: string) => supplements.get(name.toLowerCase()) ?? small(name);
  return [...new Set([...SUPPLEMENT_NAMES, ...short.map(spelled), ...substances.map(generic).map(spelled)])];
}

/**
 * Both lists as one, the short list's entries (with their brands) first. The long list's entries hold their
 * brands too ("Desvenlafaxine (Khedezla, Pristiq)"): to match with, each brand is its generic's, so a scan tells
 * that two rows are one medicine. To suggest, each of its names is a line of its own, as before.
 * `substances`: the long list's entries that are one substance (`listedSubstances`).
 */
export function nameLists(long: readonly string[], substances: readonly string[] = []): MedicationNameLists {
  const short = drugNames(MEDICATION_NAMES);
  const known = new Set(short.all.map((one) => one.folded));
  // The short names are matched with and never suggested.
  const names = drugNames([...MEDICATION_NAMES, ...MEDICATION_SHORT_NAMES, ...long]);
  const longNames = drugNames(long);
  // A combination the short list has with its parts the other way round is that one, and no second line.
  const turned = (one: { folded: string; name: string }) =>
    longNames.generic.get(one.folded) === one.name && names.generic.get(one.folded) !== one.name;
  const more = longNames.all.flatMap((one) => (known.has(one.folded) || turned(one) ? [] : [one.name]));
  return { suggested: [...MEDICATION_NAMES, ...more], ingredients: ingredientNames(substances), names };
}

const linesOf = (file: string) => file.split("\n").filter((line) => line && !line.startsWith("#"));
/** The file's names: a line each, under lines that say where they're from. */
export const listedNames = (file: string) => linesOf(file).map((line) => line.replace(/\*$/, ""));
/** Those of one substance: the file marks a brand alone and a combination with a * at the end. */
export const listedSubstances = (file: string) => linesOf(file).filter((line) => !line.endsWith("*"));

let lists: MedicationNameLists | undefined;
/** `lists` holds the long list. */
let long = false;
let asked: Promise<void> | undefined;
/** How long a screen holds a page unread for the long list (`useDrugNamesLoading`). */
const WAIT_MS = 5000;
/** The long list is here, or the last ask for it failed: either way nothing more is on its way. */
let settled = false;
const listeners = new Set<() => void>();
const tellAll = () => {
  for (const tell of listeners) tell();
};

/** Asks for the long list, once; a failed ask may be made again. */
export function loadDrugNames(): Promise<void> {
  if (!asked && settled && !long) {
    settled = false;
    tellAll();
  }
  if (asked) return asked;
  // Nobody waits on a slow network for longer than this: the short list stands in, and the long one is used
  // from when it comes.
  setTimeout(() => {
    settled = true;
    tellAll();
  }, WAIT_MS);
  // In a promise from the start: a fetch that throws at once is a failed ask too.
  asked = Promise.resolve()
    .then(() => fetch(url))
    .then(async (answer) => {
      if (!answer.ok) throw new Error(`The medicine names answered ${answer.status}`);
      const file = await answer.text();
      lists = nameLists(listedNames(file), listedSubstances(file));
      long = true;
    })
    .catch((error: unknown) => {
      // Said, not dropped: the short list stands in, and a scanned name may then be unknown.
      console.warn("Medicine names: the long list didn't load; the short one stands in", errorKind(error));
      asked = undefined;
    })
    .finally(() => {
      settled = true;
      tellAll();
    });
  return asked;
}

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => listeners.delete(tell);
};
const current = () => (lists ??= nameLists([]));

/** The medicine names there are now. */
export const useDrugNames = () => useSyncExternalStore(subscribe, current, current);

/**
 * Whether the long list is still on its way, for whoever must not read a page by the short list alone (a
 * pasted medication list). False once it is here, and once it couldn't be had: the short list stands in then.
 * Only for a screen that has asked (`loadDrugNames`).
 */
export const useDrugNamesLoading = () =>
  useSyncExternalStore(
    subscribe,
    () => !settled,
    () => !settled,
  );
