// The kit's setup: the words its components say (Close, Cancel, …) and how a
// field or message turns an error into text. An app sets them once, at its
// root, with `KitProvider`; a component with none above it (one rendered alone
// in a test) says the English below. The locale (dates, numbers) is React
// Aria's `I18nProvider`, which the app sets beside this one.

import type { ReactNode } from "react";

import { createContext, useContext, useMemo } from "react";

/** The kit's built-in words, in English: an app passes its own for any of them. */
export const KIT_WORDS = {
  close: "Close",
  cancel: "Cancel",
};

export type KitWords = typeof KIT_WORDS;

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
