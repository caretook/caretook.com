// The kit's setup: the words its components say (Close, Cancel, …), how a
// field or message turns an error into text, and the locale its date fields
// write in. An app gives them once, at its root, as a hook (`KitProvider`'s
// `useSettings`) that each kit component calls where it renders, so they follow
// a language set below the root (a page of its own language). A component with
// none above it (one rendered alone in a test) says the English (kitWords.ts,
// which a root that only sets the provider never loads), and its date fields
// write in React Aria's locale (an `I18nProvider` above, else the browser's):
// the locale is here so an app's root sets it without loading React Aria.

import type { ReactNode } from "react";

import { createContext, useContext, useMemo } from "react";

/** The kit's built-in words (`KIT_WORDS`, kitWords.ts, in English). */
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
  /** The same for a date and time, and for its date alone: neither can be cleared. */
  dateTimeUnfinished: string;
  dateUnfinished: string;
  previousMonth: string;
  nextMonth: string;
  /** The time picker's two selects, named for its label, and its "none" hour. */
  hourOf: (label: string) => string;
  minuteOf: (label: string) => string;
  noTime: string;
  /** What a form tab's markers say, after its label, to a screen reader. */
  tabFilled: string;
  tabCheck: string;
  tabError: string;
};

/** How an error a field or a message was given reads on screen (a string's translation). */
export type ErrorText = (message: string) => string;

export type KitSettings = {
  /** The app's words, any it leaves out in English. */
  words?: Partial<KitWords>;
  /** An error message as people read it; unset, as it was given. */
  errorText?: ErrorText;
  /** The locale the date fields write in (`en-US`); unset, React Aria's. */
  locale?: string;
};

const asGiven: ErrorText = (message) => message;
const english = (): KitSettings => ({});

const KitContext = createContext(english);

/**
 * The app's kit settings for everything inside: `useSettings`, a hook defined
 * once (outside any component), which each kit component calls where it renders.
 */
export function KitProvider({
  useSettings,
  children,
}: {
  useSettings: () => KitSettings;
  children: ReactNode;
}) {
  return <KitContext value={useSettings}>{children}</KitContext>;
}

/** The settings where a kit component renders. */
const useKit = (): KitSettings => useContext(KitContext)();

/** The words the app gave, for `useKitText` (kitWords.ts), which fills in the rest. */
export const useGivenWords = (): Partial<KitWords> | undefined => useKit().words;

/** An error as people read it: a string through the app's `errorText`, anything else as it is. */
export const useErrorText = () => {
  const errorText = useKit().errorText ?? asGiven;
  return useMemo(
    () =>
      <T,>(message: T): T | string =>
        typeof message === "string" ? errorText(message) : message,
    [errorText],
  );
};

/** The app's locale for the kit's date fields, if it gave one. */
export const useKitLocale = (): string | undefined => useKit().locale;
