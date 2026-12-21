// The kit's setup: the words its components say (Close, Cancel, …) and how a
// field or message turns an error into text. An app sets them once, at its
// root, with `KitProvider`; a component with none above it (one rendered alone
// in a test) says the English below. The locale (dates, numbers) is React
// Aria's `I18nProvider`, which the app sets beside this one.

import type { ReactNode } from "react";

import { createContext, useContext, useMemo } from "react";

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
  previousMonth: "Previous month",
  nextMonth: "Next month",
};

export type KitWords = {
  close: string;
  cancel: string;
  /** Closes a panel that has nothing to save (the help panel). */
  done: string;
  /** A toast's x. */
  dismiss: string;
  /** A toast's Undo. */
  undo: string;
  /** A removable chip's x, named for its chip. */
  remove: (label: string) => string;
  /** The sheet's question when it closes with changes. */
  discard: string;
  discardTitle: string;
  discardMessage: string;
  keepEditing: string;
  /** A combo box's list with nothing that matches. */
  noMatches: string;
  /** The date field's calendar button, its clear button, and its messages. */
  chooseDate: string;
  clearDate: string;
  /** A required date left empty. */
  dateMissing: string;
  /** Saved with only part of a day typed. */
  dayUnfinished: string;
  previousMonth: string;
  nextMonth: string;
};

/** How an error a field or a message was given reads on screen (a string's translation). */
export type ErrorText = (message: string) => string;

export type KitSettings = {
  /** The app's words, any it leaves out in English. */
  words?: Partial<KitWords>;
  /** An error message as people read it; unset, as it was given. */
  errorText?: ErrorText;
};

type Kit = { words: KitWords; errorText: ErrorText };

const asGiven: ErrorText = (message) => message;
const ENGLISH: Kit = { words: KIT_WORDS, errorText: asGiven };

const KitContext = createContext<Kit>(ENGLISH);

/** The app's kit settings for everything inside. */
export function KitProvider({ words, errorText, children }: KitSettings & { children: ReactNode }) {
  const kit = useMemo(
    () => ({ words: { ...KIT_WORDS, ...words }, errorText: errorText ?? asGiven }),
    [words, errorText],
  );
  return <KitContext value={kit}>{children}</KitContext>;
}

/** The kit's words, the app's where it gave them. */
export const useKitText = (): KitWords => useContext(KitContext).words;

/** An error as people read it: a string through the app's `errorText`, anything else as it is. */
export const useErrorText = () => {
  const { errorText } = useContext(KitContext);
  return useMemo(
    () =>
      <T,>(message: T): T | string =>
        typeof message === "string" ? errorText(message) : message,
    [errorText],
  );
};
