import type { FieldIssue } from "../../../../lib/core/api";
import type { Measure, Nutrient, NutritionDetails, UnitChoices, VitalFieldSpec } from "@caretook/data/schema";
import type { Words } from "@caretook/data/i18n";

import { nutritionText, timelineForms } from "@caretook/data/i18n";
import {
  BP_ORDER_MESSAGE,
  fieldRange,
  fieldUnitLabel,
  measureToDisplay,
  measureUnitLabel,
  NUTRIENTS,
  NUTRITION_LIMITS,
} from "@caretook/data/schema";
import { formatNumber } from "../../../../lib/core/format";
import { activeWords } from "../../../../lib/i18n/useWords";

// Which of a save's issues each EntryForm field shows, and in what words. Each takes the `words` to say it in
// last (`useWords()` in a component), the language in use without them.

// Plain-language messages for the fields people most often miss. The
// server's Zod messages ("Too small: expected string…") aren't for users.
const FRIENDLY = {
  "details.name": "issues.symptomName",
  details: "issues.symptomName",
  occurredAt: "issues.occurredAt",
  "details.portion": "issues.portion",
} as const;

/** The message for the first issue on any of `paths`, friendly where we have words for it, said in `words`. */
export const issueForIn = (words: Words, issues: FieldIssue[], ...paths: string[]) => {
  const issue = issues.find((i) => paths.includes(i.path));
  if (!issue) return undefined;
  const friendly = FRIENDLY[issue.path as keyof typeof FRIENDLY];
  return friendly ? words.of(timelineForms)(friendly) : issue.message;
};

/** `issueForIn` in the language in use. */
export const issueFor = (issues: FieldIssue[], ...paths: string[]) =>
  issueForIn(activeWords(), issues, ...paths);

/** A problem with the readings list itself (none, or a type twice), in words. */
export const readingsIssue = (issues: FieldIssue[], words: Words = activeWords()) =>
  issues.some((i) => i.path === "details.readings" || i.path === "details")
    ? words.of(timelineForms)("issues.readings")
    : undefined;

/**
 * The message for one field of the reading at `index`: an issue on the field,
 * or on the whole reading, in words that name the range in the user's units.
 * Blood pressure's order rule is shown as it is (the field translates it).
 */
export const vitalFieldIssue = (
  issues: FieldIssue[],
  index: number,
  field: VitalFieldSpec,
  units: UnitChoices,
  words: Words = activeWords(),
) => {
  const issue = issues.find(
    (i) => i.path === `details.readings.${index}.${field.key}` || i.path === `details.readings.${index}`,
  );
  if (!issue) return undefined;
  if (issue.message === BP_ORDER_MESSAGE) return issue.message;
  const t = words.of(timelineForms);
  const { min, max } = fieldRange(field, units);
  const unit = fieldUnitLabel(field, units);
  const bounds = { min: formatNumber(min, 3, words.language), max: formatNumber(max, 3, words.language) };
  const range =
    unit && unit !== "/10" ? t("issues.range.unit", { ...bounds, unit }) : t("issues.range.plain", bounds);
  if (field.optional)
    return t(field.integer ? "issues.enter.optionalWhole" : "issues.enter.optionalNumber", { range });
  return t(field.integer ? "issues.enter.whole" : "issues.enter.number", { range });
};

/**
 * The message for a nutrition amount (a drink's volume, a food's or drink's energy):
 * an issue on its field, in words that name the range in the user's unit.
 */
export const amountIssue = (
  issues: FieldIssue[],
  measure: Extract<Measure, keyof typeof NUTRITION_LIMITS>,
  units: UnitChoices,
  words: Words = activeWords(),
) => {
  if (!issues.some((i) => i.path === `details.${measure}`)) return undefined;
  const t = words.of(timelineForms);
  const { min, max } = NUTRITION_LIMITS[measure];
  const shown = (n: number) => formatNumber(measureToDisplay(measure, n, units), 3, words.language);
  const range = t("issues.range.unit", {
    min: shown(min),
    max: shown(max),
    unit: measureUnitLabel(measure, units),
  });
  // The energy may be left blank; a drink's amount may not.
  return t(measure === "energy" ? "issues.enter.optionalNumber" : "issues.enter.number", { range });
};

/**
 * What to say when totals beside the calories are refused, which only a scaled
 * one is, past its limit: which, and what to do about it.
 */
export const storedTotalsIssue = (
  issues: FieldIssue[],
  item: NutritionDetails["item"],
  words: Words = activeWords(),
) => {
  const refused = new Set(
    issues.flatMap(({ path }) => /^details\.(?:nutrients\.)?(\w+)$/.exec(path)?.[1] ?? []),
  );
  const names = [
    ...(Object.keys(NUTRIENTS) as Nutrient[])
      .filter((nutrient) => refused.has(nutrient))
      .map((nutrient) => words.of(nutritionText)(`nutrient.${nutrient}`)),
    ...(refused.has("servings") ? [words.of(nutritionText)("servings")] : []),
  ];
  const [name] = names;
  if (!name) return undefined;
  const t = words.of(timelineForms);
  const wrong = names.length > 1 ? t("otherTotals.tooLarge.some") : t("otherTotals.tooLarge.one", { name });
  return `${wrong} ${t(`otherTotals.makeSmaller.${item}`)}`;
};
