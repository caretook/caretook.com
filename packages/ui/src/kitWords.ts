// The kit's built-in words in English, and the hook its components read them
// with: the app's (`KitProvider`) where it gave them, else these. Apart from
// kit.tsx so an app's root, which only sets the provider, doesn't load them.

import type { KitWords } from "./kit";

import { useMemo } from "react";
import { useGivenWords } from "./kit";

/** The kit's built-in words, in English: an app passes its own for any of them. */
export const KIT_WORDS: KitWords = {
  close: "Close",
  cancel: "Cancel",
  done: "Done",
  dismiss: "Dismiss",
  undo: "Undo",
  remove: (label) => `Remove ${label}`,
  discard: "Discard",
  discardTitle: "Discard changes?",
  discardMessage: "What you changed here won't be saved.",
  keepEditing: "Keep editing",
  noMatches: "No matches",
  chooseDate: "Pick a date",
  clearDate: "Clear date",
  dateMissing: "Choose a date.",
  dayUnfinished: "Finish the date, or clear it.",
  dateTimeUnfinished: "Finish the date and time.",
  dateUnfinished: "Finish the date.",
  previousMonth: "Previous month",
  nextMonth: "Next month",
  hourOf: (label) => `${label} hour`,
  minuteOf: (label) => `${label} minute`,
  noTime: "No time",
  tabFilled: "filled in",
  tabCheck: "check it",
  tabError: "has an error",
};

/** The kit's words, the app's where it gave them. */
export const useKitText = (): KitWords => {
  const given = useGivenWords();
  return useMemo(() => (given ? { ...KIT_WORDS, ...given } : KIT_WORDS), [given]);
};
