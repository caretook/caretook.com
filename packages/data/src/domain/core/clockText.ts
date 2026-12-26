import { ENGLISH, type Words } from "../../i18n/words";
import { dateTimeFormatOf } from "./dateFormat";

/** The hour and minute of a UTC moment. */
const clockFormat = dateTimeFormatOf({ hour: "numeric", minute: "2-digit" });

/**
 * A stored "HH:MM" as people read it: with no locale, the 24-hour text without the hour's
 * leading zero ("08:00" is "8:00"); with one, the locale's own clock ("8:00 AM", "20:00").
 * Text that isn't "HH:MM" comes back as given.
 */
export const clockText = (time: string, words: Words = ENGLISH): string => {
  const parts = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!parts) return time;
  if (words.locale === undefined) return time.replace(/^0(\d:)/, "$1");
  return clockFormat(words.locale, "UTC").format(Date.UTC(2000, 0, 1, Number(parts[1]), Number(parts[2])));
};
