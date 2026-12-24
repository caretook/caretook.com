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
      lists = nameLists(listedNames(await answer.text()));
      long = true;
    })
    .catch((error: unknown) => {
      // Said, not dropped: the short list stands in, and a scanned name may then be unknown.
      console.warn(
        "Medicine names: the long list didn't load; the short one stands in",
        error instanceof Error ? `${error.name}: ${error.message}` : "unknown error",
      );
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
