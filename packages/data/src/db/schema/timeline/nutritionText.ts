import type { Nutrient, NutritionDay, NutritionDetails, NutritionTotals } from "./nutrition";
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

/** An energy in the user's unit: "230 kcal". */
export const energyText = (kcal: number, units: UnitChoices, words: Words = ENGLISH): string =>
  amount("energy", kcal, units, words);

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

/** One piece of a day's food and drink: its words, more for where there is room, and whether it stands out. */
export type NutritionDayPart = { text: string; detail?: string; highlight: boolean };

/**
 * A day's food and drink in words: the drinks, then the calories. Some amounts
 * are guesses and nothing records which, so a total is always "about", or "at
 * least" when calories are missing. With none known, it says how many are missing.
 * A number never parts from its unit where a line wraps.
 */
export const nutritionDayText = (
  day: NutritionDay,
  units: UnitChoices,
  words: Words = ENGLISH,
): NutritionDayPart[] => {
  const t = words.of(nutritionText);
  const { entries, volume, energy, missing } = day;
  const unbroken = (measure: Measure, value: number) =>
    amount(measure, value, units, words).replaceAll(" ", "\u00a0");
  const parts: NutritionDayPart[] = [];
  if (volume !== null) {
    const drinks = t("day.drinks", { volume: unbroken("volume", volume) });
    parts.push({ text: drinks, highlight: true });
  }
  if (energy === null) {
    parts.push({ text: t("day.allMissing", { missing, entries }), highlight: false });
    return parts;
  }
  const total = { energy: unbroken("energy", energy) };
  parts.push(
    missing
      ? { text: t("day.atLeast", total), detail: t("day.missing", { missing, entries }), highlight: true }
      : { text: t("day.about", total), highlight: true },
  );
  return parts;
};

/** How many rows of the panel a nutrient is part of: 0 for total fat, 2 for added sugars. */
const nutrientDepth = (nutrient: Nutrient): number => {
  const { parent }: { unit: string; parent?: Nutrient } = NUTRIENTS[nutrient];
  return parent ? nutrientDepth(parent) + 1 : 0;
};

/** One of an entry's other totals, as it reads: its name, its amount in the label's unit, how far in it is listed. */
export type NutrientLine = { nutrient: Nutrient; name: string; amount: string; depth: number };

/**
 * The known nutrients, in the panel's order. Amounts are rounded as a label's
 * are (whole from 10 up, else one decimal), or `exact`, to the two decimals
 * they are scaled to.
 */
export const nutrientLines = (
  { nutrients }: Pick<NutritionTotals, "nutrients">,
  words: Words = ENGLISH,
  { exact = false }: { exact?: boolean } = {},
): NutrientLine[] => {
  const t = words.of(nutritionText);
  return (Object.keys(NUTRIENTS) as Nutrient[]).flatMap((nutrient) => {
    const value = nutrients?.[nutrient];
    if (value == null) return [];
    const number = written(value, exact ? 2 : value >= 10 ? 0 : 1, words);
    return [
      {
        nutrient,
        name: t(`nutrient.${nutrient}`),
        amount: `${number} ${NUTRIENTS[nutrient].unit}`,
        depth: nutrientDepth(nutrient),
      },
    ];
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

/** Every total beside the calories, exact, on one line ("Servings: 2 · Sodium 480 mg · Protein 12 g"); "" for none. */
export const nutrientsText = (totals: NutritionTotals, words: Words = ENGLISH): string => {
  const serving = servingLine(totals, words);
  return [
    ...(serving ? [`${serving.name}: ${serving.amount}`] : []),
    ...nutrientLines(totals, words, { exact: true }).map((line) => `${line.name} ${line.amount}`),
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
