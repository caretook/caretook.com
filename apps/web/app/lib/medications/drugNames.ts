import type { DrugNames } from "@caretook/data/domain";

import { drugNames } from "@caretook/data/domain";
import { useSyncExternalStore } from "react";
import url from "./data/drugNames.txt?url";
import { MEDICATION_NAMES } from "./medicationNameList";

// The long list of medicine names (scripts/data/buildDrugNames.mjs): a file of
// its own, asked for once the app is idle (`DrugNameLoader`). Until it's here,
// and if it can't be had, the short list stands in.

export type MedicationNameLists = {
  /** To suggest from: the short list, then the long one's names it doesn't have. */
  suggested: readonly string[];
  /** To match a printed name with. */
  names: DrugNames;
};

/** Both lists as one, the short list's entries (with their brands) first. */
export function nameLists(long: readonly string[]): MedicationNameLists {
  const known = new Set(drugNames(MEDICATION_NAMES).all.map((one) => one.folded));
  const more = drugNames(long).all.flatMap((one) => (known.has(one.folded) ? [] : [one.name]));
  const suggested = [...MEDICATION_NAMES, ...more];
  return { suggested, names: drugNames(suggested) };
}

/** The file's names: a line each, under a line that says where they're from. */
export const listedNames = (file: string) => file.split("\n").filter((line) => line && !line.startsWith("#"));

let lists: MedicationNameLists | undefined;
let asked: Promise<void> | undefined;
const listeners = new Set<() => void>();

/** Asks for the long list, once; a failed ask may be made again. */
export function loadDrugNames(): Promise<void> {
  asked ??= fetch(url)
    .then(async (answer) => {
      if (!answer.ok) throw new Error(`The medicine names answered ${answer.status}`);
      lists = nameLists(listedNames(await answer.text()));
      for (const tell of listeners) tell();
    })
    .catch((error: unknown) => {
      // Said, not dropped: the short list stands in, and a scanned name may then be unknown.
      console.warn(
        "Medicine names: the long list didn't load; the short one stands in",
        error instanceof Error ? `${error.name}: ${error.message}` : "unknown error",
      );
      asked = undefined;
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
