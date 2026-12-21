import type { Language } from "@caretook/data/language";

import { common, SOURCE_LANGUAGE } from "@caretook/data/i18n";
import { messageText } from "./messageText";
import { activeLanguage, activeText, textOf } from "./text";

// Apart, so the root (the kit's provider) loads only these.
export { messageText, useMessageText } from "./messageText";

// Errors as people read them. Services and schemas speak English; another
// language's words are in `errors`, which loads with that language, its English
// beside it to look a message up by. English shows what it was sent.

/** A key looked up by value, which `t`'s own types can't check. */
type Say = (key: string, values?: Record<string, string>) => string;

/** The namespace's own words; its English registers with the translation (`applyLanguage`). */
const words = (language: Language) => activeText().getFixedT(language, "errors") as unknown as Say;

type ApiError = { status?: number; message?: string; data?: unknown };

/**
 * What a failed API call says: its code's words, else the server's message; a
 * 500 (and one with no message) the generic line. English takes the server's
 * message as it is.
 */
export const errorText = (e: unknown, language: Language = activeLanguage()): string => {
  const { status, message, data } = (e ?? {}) as ApiError;
  const code = (data as { code?: unknown } | undefined)?.code;
  // No status and no code: not an answer of ours.
  const failed = status === undefined ? typeof code !== "string" : status >= 500;
  if (failed || !message) return textOf(common)("errors.generic", { lng: language });
  if (language === SOURCE_LANGUAGE) return message;
  if (typeof code === "string") {
    const key = `codes.${code.replaceAll(":", ".")}`;
    if (activeText().exists(key, { ns: "errors", lng: language })) return words(language)(key);
  }
  return messageText(message, language);
};
