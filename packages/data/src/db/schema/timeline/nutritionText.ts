import type { NutritionDetails } from "./nutrition";
import type { TimelineEntryDetails } from "./timelineEntry";
import type { Measure, UnitChoices } from "./vitals";

import { entryKind } from "../../../i18n/en/labels/timeline";
import { nutritionText } from "../../../i18n/en/nutritionText";
import { labelWords } from "../../../i18n/labelWords";
import { ENGLISH, type Words } from "../../../i18n/words";
import { isNutritionDetails } from "./nutrition";
import { measureToDisplay, measureUnitLabel } from "./vitals";

// How a nutrition entry reads, in the user's units and language. Units are
// the user's choice and never translated.

/**
 * A stored (canonical) amount in the user's unit, with that unit: "240 mL", "8.1 fl oz", "2510 kJ".
 * Ungrouped, so a Spanish "2.510" never reads as a decimal.
 */
const amount = (measure: Measure, value: number, units: UnitChoices, words: Words) => {
  const number = measureToDisplay(measure, value, units).toLocaleString(words.locale, {
    maximumFractionDigits: 1,
    useGrouping: false,
  });
  return `${number} ${measureUnitLabel(measure, units)}`;
};

/** The row's body line: a food's portion and its energy if known ("Ate half · 600 kcal"), a drink's volume ("240 mL"). */
export const nutritionLine = (
  details: NutritionDetails,
  units: UnitChoices,
  words: Words = ENGLISH,
): string => {
  if (details.item === "drink") return amount("volume", details.volume, units, words);
  const t = words.of(nutritionText);
  const portion = t(`portion.${details.portion}`);
  return details.energy == null
    ? portion
    : t("line", { portion, energy: amount("energy", details.energy, units, words) });
};

/** The row's title: what was eaten or drunk, else "Food" or "Drink" (a scrubbed entry: the kind's name). */
export const nutritionTitle = (
  entry: { title?: string | null; details?: TimelineEntryDetails | null },
  words: Words = ENGLISH,
): string => {
  const title = entry.title?.trim();
  if (title) return title;
  if (!isNutritionDetails(entry.details)) return labelWords({ entryKind }, "nutrition", words);
  return words.of(nutritionText)(`item.${entry.details.item}`);
};
