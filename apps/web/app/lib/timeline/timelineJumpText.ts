import type { Language } from "@caretook/data/language";

import { entryWords } from "@caretook/data/i18n";
import { localeFor } from "../i18n/locale";
import { activeLanguage } from "../i18n/text";
import { activeWords } from "../i18n/useWords";
import { jumpDayText } from "./timelineJump";

// What the list says about the day jumped to, apart from `timelineJump.ts` for the reason there.

/**
 * What the list says when the chosen day isn't the day shown: `shownDay` is
 * the window's first day, or null with nothing on or before the chosen one.
 * Null when the chosen day is the one shown.
 */
export const jumpNotice = ({
  day,
  shownDay,
  filtered,
  language = activeLanguage(),
}: {
  day: string;
  shownDay: string | null;
  /** A kind, author or vital filter is on, so the day may hold entries it hides. */
  filtered: boolean;
  language?: Language;
}) => {
  if (shownDay === day) return null;
  const locale = localeFor(language);
  const t = activeWords(language).of(entryWords);
  const chosen = jumpDayText(day, locale);
  if (shownDay === null) return t(filtered ? "jump.noneMatching" : "jump.none", { day: chosen });
  return t(filtered ? "jump.earlierMatching" : "jump.earlier", {
    day: chosen,
    shown: jumpDayText(shownDay, locale),
  });
};
