// The kit's setup: the words its components say (Close, Cancel, …) and how a
// field or message turns an error into text. An app sets them once, at its
// root, with `KitProvider`; a component with none above it (one rendered alone
// in a test) says the English (kitWords.ts, which a root that only sets the
// provider never loads). The locale its date fields write in is
// the app's `locale` here, else React Aria's (an `I18nProvider` above, else the
// browser's): here, so an app's root sets it without loading React Aria.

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
  /** The locale the date fields write in (`en-US`); unset, React Aria's. */
  locale?: string;
};

type Kit = { words?: Partial<KitWords>; errorText: ErrorText; locale?: string };

const asGiven: ErrorText = (message) => message;
const ENGLISH: Kit = { errorText: asGiven };

const KitContext = createContext<Kit>(ENGLISH);

/** The app's kit settings for everything inside. */
export function KitProvider({ words, errorText, locale, children }: KitSettings & { children: ReactNode }) {
  const kit = useMemo(() => ({ words, errorText: errorText ?? asGiven, locale }), [words, errorText, locale]);
  return <KitContext value={kit}>{children}</KitContext>;
}

/** The words the app gave, for `useKitText` (kitWords.ts), which fills in the rest. */
export const useGivenWords = (): Partial<KitWords> | undefined => useContext(KitContext).words;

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

/** The app's locale for the kit's date fields, if it gave one. */
export const useKitLocale = (): string | undefined => useContext(KitContext).locale;
