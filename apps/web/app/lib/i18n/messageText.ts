import type { Language } from "@caretook/data/language";

import { useCallback } from "react";
import { activeLanguage, activeText, translateMessage } from "./text";
import { useLanguage } from "./useText";

// A schema's or a service's message in the language on screen, apart from
// errorText.ts (an API error's words) so the root, which sets the kit's error
// text (`AppKit`), loads only this.

/** A message a schema or a service wrote, in `language`; one the catalog doesn't know stays as it is. */
export const messageText = (message: string, language: Language = activeLanguage()): string =>
  translateMessage?.(activeText(), message, language) ?? message;

/** `messageText` in the language on screen: what the kit's fields and messages show an error through. */
export const useMessageText = () => {
  const language = useLanguage();
  return useCallback(
    <T>(message: T) => (typeof message === "string" ? messageText(message, language) : message),
    [language],
  );
};
