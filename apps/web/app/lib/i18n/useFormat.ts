import { useMemo } from "react";
import { dayLabel } from "@caretook/data/domain";
import * as format from "../core/format";
import { localeFor } from "./locale";
import { useLanguage } from "./useText";

/** The format helpers bound to the language on screen: what they return follows a switch. */
export const useFormat = () => {
  const language = useLanguage();
  return useMemo(
    () => ({
      /** For a lib function that takes a `locale`. */
      locale: localeFor(language),
      day: (iso: string) => format.formatDay(iso, language),
      time: (iso: string) => format.formatTime(iso, language),
      hour: (hour: number) => format.formatHour(hour, language),
      timeInZone: (iso: string, timeZone: string) => format.formatTimeInZone(iso, timeZone, language),
      ago: (iso: string, now?: number) => format.formatAgo(iso, now, language),
      relative: (iso: string, now?: number) => format.formatRelative(iso, now, language),
      list: (items: readonly string[]) => format.formatList(items, language),
      number: (value: number, digits?: number) => format.formatNumber(value, digits, language),
      dayLabel: (iso: string, timeZone: string, now: Date) =>
        dayLabel(iso, timeZone, now, localeFor(language), format.dayWords(language)),
    }),
    [language],
  );
};
