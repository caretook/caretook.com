import type { DrugNames, FindSupplement } from "@caretook/data/domain";

import { drugNames, ingredientName, SUPPLEMENT_NAMES, supplementFinder } from "@caretook/data/domain";
import { useSyncExternalStore } from "react";
import { errorKind } from "~/lib/scan/errorKind";
import url from "./data/drugNames.txt?url";
import supplementsUrl from "./data/supplementNames.txt?url";
import { MEDICATION_NAMES, MEDICATION_SHORT_NAMES } from "./medicationNameList";

// The long lists of medicine and supplement names (scripts/data/buildDrugNames.mjs,
// buildSupplementNames.mjs): files of their own, asked for once the app is idle
// (`DrugNameLoader`). Until one is here, and if it can't be had, its short list
// stands in.

/** Names to suggest as an ingredient, single substances, never a brand or a combination: the common supplements, the rest of them, the medicines that are none. */
export type IngredientNames = readonly [
  common: readonly string[],
  supplements: readonly string[],
  medicines: readonly string[],
];

export type MedicationNameLists = {
  /** To suggest from: the short list, then the long one's names it doesn't have. */
  suggested: readonly string[];
  ingredients: IngredientNames;
  /** To match a printed name with. */
  names: DrugNames;
  /** To match a printed supplement with. */
  supplement: FindSupplement;
};

/** More than one substance, though no hyphen or mark says so. */
const MIXED = new Set(["Calcium with vitamin D", "Multivitamin", "Vitamin B complex"]);
const generic = (entry: string) => entry.replace(/\s*\(.*$/, "");

/** The medicines that are no supplement: the short list's substances, then the long list's. */
function medicineNames(supplement: FindSupplement, substances: readonly string[]): string[] {
  const short = MEDICATION_NAMES.map(generic).filter((name) => !name.includes("-"));
  const medicines = [...short, ...substances.map(generic)].filter(
    (name) => !MIXED.has(name) && !supplement(name),
  );
  return [...new Set(medicines.map((name) => ingredientName(name)))];
}

/**
 * Both lists as one, the short list's entries (with their brands) first. The long list's entries hold their
 * brands too ("Desvenlafaxine (Khedezla, Pristiq)"): to match with, each brand is its generic's, so a scan tells
 * that two rows are one medicine. To suggest, each of its names is a line of its own, as before.
 * `substances`: the long list's entries that are one substance (`listedSubstances`). `longSupplements`: the long
 * list of supplements, less those the short one spells its own way ("Beta-Carotene").
 */
export function nameLists(
  long: readonly string[],
  substances: readonly string[] = [],
  longSupplements: readonly string[] = [],
): MedicationNameLists {
  const isCommon = supplementFinder(SUPPLEMENT_NAMES);
  const more = longSupplements.filter((name) => !isCommon(name));
  const supplement = supplementFinder([...SUPPLEMENT_NAMES, ...more]);
  const short = drugNames(MEDICATION_NAMES);
  const known = new Set(short.all.map((one) => one.folded));
  // The short names are matched with and never suggested.
  const names = drugNames([...MEDICATION_NAMES, ...MEDICATION_SHORT_NAMES, ...long]);
  const longNames = drugNames(long);
  // A combination the short list has with its parts the other way round is that one, and no second line.
  const turned = (one: { folded: string; name: string }) =>
    longNames.generic.get(one.folded) === one.name && names.generic.get(one.folded) !== one.name;
  const others = longNames.all.flatMap((one) => (known.has(one.folded) || turned(one) ? [] : [one.name]));
  return {
    suggested: [...MEDICATION_NAMES, ...others],
    ingredients: [SUPPLEMENT_NAMES, more, medicineNames(supplement, substances)],
    names,
    supplement,
  };
}

const linesOf = (file: string) => file.split("\n").filter((line) => line && !line.startsWith("#"));
/** The file's names: a line each, under lines that say where they're from. */
export const listedNames = (file: string) => linesOf(file).map((line) => line.replace(/\*$/, ""));
/** Those of one substance: the file marks a brand alone and a combination with a * at the end. */
export const listedSubstances = (file: string) => linesOf(file).filter((line) => !line.endsWith("*"));

let lists: MedicationNameLists | undefined;
/** `lists` holds both long lists. */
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

async function fileAt(at: string): Promise<string> {
  const answer = await fetch(at);
  if (!answer.ok) throw new Error(`The medicine names answered ${answer.status}`);
  return answer.text();
}

/** Asks for the long lists, once; a failed ask may be made again. */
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
  asked = Promise.allSettled([fileAt(url), fileAt(supplementsUrl)])
    .then(([medicines, supplements]) => {
      const file = medicines.status === "fulfilled" ? medicines.value : "";
      // One that came is used, whatever became of the other.
      lists = nameLists(
        listedNames(file),
        listedSubstances(file),
        supplements.status === "fulfilled" ? listedNames(supplements.value) : [],
      );
      for (const one of [medicines, supplements]) if (one.status === "rejected") throw one.reason;
      long = true;
    })
    .catch((error: unknown) => {
      // Said, not dropped: the short list stands in, and a scanned name may then be unknown.
      console.warn("Medicine names: a long list didn't load; its short one stands in", errorKind(error));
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
