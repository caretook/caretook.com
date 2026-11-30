import type { Language } from "@caretook/data/language";

import { localeFor } from "../i18n/locale";
import { activeLanguage } from "../i18n/text";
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
  const entries = filtered ? "matching entries" : "entries";
  const chosen = jumpDayText(day, locale);
  if (shownDay === null) return `No ${entries} on or before ${chosen}.`;
  return `No ${entries} on ${chosen}. Showing ${jumpDayText(shownDay, locale)}, the nearest earlier day.`;
};
