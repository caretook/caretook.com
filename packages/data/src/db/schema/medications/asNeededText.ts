import { medicationText } from "../../../i18n/en/medicationText";
import { ENGLISH, type Words } from "../../../i18n/words";

// How as needed reads, with its limits: a medication's schedule and an
// as-needed pass's timing say it alike.

/**
 * "As needed, up to 4 a day, at least 4 hours apart", "As needed, at least 1
 * hour apart", "As needed, up to 4 a day", "As needed".
 */
export const asNeededText = (
  { maxPerDay: max, minMinutes }: { maxPerDay?: number; minMinutes?: number },
  words: Words = ENGLISH,
): string => {
  const t = words.of(medicationText);
  if (minMinutes) {
    const count = minMinutes / 60;
    return max ? t("schedule.asNeededMaxGap", { max, count }) : t("schedule.asNeededGap", { count });
  }
  return max ? t("schedule.asNeededMax", { max }) : t("schedule.asNeeded");
};
