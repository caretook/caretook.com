import type { Nutrient, NutritionDetails, NutritionTotals } from "./nutrition";
import type { TimelineEntryDetails } from "./timelineEntry";
import type { Measure, UnitChoices } from "./vitals";

import { entryKind } from "../../../i18n/en/labels/timeline";
import { nutritionText } from "../../../i18n/en/nutritionText";
import { labelWords } from "../../../i18n/labelWords";
import { ENGLISH, type Words } from "../../../i18n/words";
import { isNutritionDetails, NUTRIENTS } from "./nutrition";
import { measureToDisplay, measureUnitLabel } from "./vitals";

// How a nutrition entry reads, in the user's units and language. Units are
// the user's choice and never translated.

const written = (value: number, decimals: number, words: Words) =>
  value.toLocaleString(words.locale, { maximumFractionDigits: decimals, useGrouping: false });

/**
 * A stored (canonical) amount in the user's unit, with that unit: "240 mL", "8.1 fl oz", "2510 kJ".
 * Ungrouped, so a Spanish "2.510" never reads as a decimal.
 */
const amount = (measure: Measure, value: number, units: UnitChoices, words: Words) =>
  `${written(measureToDisplay(measure, value, units), 1, words)} ${measureUnitLabel(measure, units)}`;

/** The row's body line: a food's portion or a drink's volume, and the energy if known ("Ate half · 600 kcal", "240 mL"). */
export const nutritionLine = (
  details: NutritionDetails,
  units: UnitChoices,
  words: Words = ENGLISH,
): string => {
  const t = words.of(nutritionText);
  const had =
    details.item === "drink"
      ? amount("volume", details.volume, units, words)
      : t(`portion.${details.portion}`);
  return details.energy == null
    ? had
    : t("line", { had, energy: amount("energy", details.energy, units, words) });
};

/** One of an entry's other totals, as it reads: its name, its amount in the label's unit, the one it is part of. */
export type NutrientLine = { nutrient: Nutrient; name: string; amount: string; parent?: Nutrient };

/** The known nutrients, in the panel's order. */
export const nutrientLines = (
  { nutrients }: Pick<NutritionTotals, "nutrients">,
  words: Words = ENGLISH,
): NutrientLine[] => {
  const t = words.of(nutritionText);
  return (Object.keys(NUTRIENTS) as Nutrient[]).flatMap((nutrient) => {
    const value = nutrients?.[nutrient];
    if (value == null) return [];
    const { unit, parent }: { unit: string; parent?: Nutrient } = NUTRIENTS[nutrient];
    const line = { nutrient, name: t(`nutrient.${nutrient}`), amount: `${written(value, 2, words)} ${unit}` };
    return [parent ? { ...line, parent } : line];
  });
};

/** The serving the totals came from, and how many were had ("Servings", "2 × 1 bottle (237 mL)"); undefined for neither. */
export const servingLine = (
  { serving, servings }: Pick<NutritionTotals, "serving" | "servings">,
  words: Words = ENGLISH,
): { name: string; amount: string } | undefined => {
  const t = words.of(nutritionText);
  if (servings === undefined) return serving ? { name: t("serving"), amount: serving } : undefined;
  const count = written(servings, 2, words);
  return { name: t("servings"), amount: serving ? `${count} × ${serving}` : count };
};

/** Every total beside the calories, on one line ("Servings: 2 · Sodium 480 mg · Protein 12 g"); "" for none. */
export const nutrientsText = (totals: NutritionTotals, words: Words = ENGLISH): string => {
  const serving = servingLine(totals, words);
  return [
    ...(serving ? [`${serving.name}: ${serving.amount}`] : []),
    ...nutrientLines(totals, words).map((line) => `${line.name} ${line.amount}`),
  ].join(" · ");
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
