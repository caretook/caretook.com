import type { LabResult } from "./labValues";

import { vitalText } from "../../../i18n/en/vitalText";
import { ENGLISH, type Words } from "../../../i18n/words";
import { labFlag } from "./labValues";
import { withUnit } from "./vitalText";

// How a report's results read, apart from their rules (labValues.ts). Units
// are the report's own and never translated or converted.

/** A number as the words' locale writes it, keeping the decimals it was given. */
const labNumber = (value: number, words: Words) =>
  value.toLocaleString(words.locale, { maximumFractionDigits: 10 });

/** A result's value, number or words, with its unit: "131 mmol/L". */
export const labValue = (
  { value, text, unit }: Pick<LabResult, "value" | "text" | "unit">,
  words: Words = ENGLISH,
) => withUnit(value != null ? labNumber(value, words) : (text ?? ""), unit ?? "");

/** The range the report prints: "Normal range 135 to 145"; null with none. */
export const labRange = (
  { low, high, rangeText }: Pick<LabResult, "low" | "high" | "rangeText">,
  words: Words = ENGLISH,
): string | null => {
  const t = words.of(vitalText);
  if (rangeText != null) return t("lab.rangeWords", { range: rangeText });
  if (low != null && high != null)
    return t("lab.range", { low: labNumber(low, words), high: labNumber(high, words) });
  if (low != null) return t("lab.rangeFrom", { low: labNumber(low, words) });
  if (high != null) return t("lab.rangeUpTo", { high: labNumber(high, words) });
  return null;
};

/** The name a result was saved under, where it stands under another of its test's: "As Sodium, Serum". */
export const labSavedAs = ({ name }: Pick<LabResult, "name">, words: Words = ENGLISH): string =>
  words.of(vitalText)("lab.savedAs", { name });

/** The word for the flag `labFlag` shows: "Low"; null with none. */
export const labFlagWord = (
  result: Pick<LabResult, "value" | "low" | "high" | "flag">,
  words: Words = ENGLISH,
): string | null => {
  const flag = labFlag(result);
  return flag && words.of(vitalText)(`lab.${flag}`);
};

/** A result without its test's name: "131 mmol/L, Low". */
export const labReading = (result: Omit<LabResult, "name">, words: Words = ENGLISH): string => {
  const value = labValue(result, words);
  const flag = labFlagWord(result, words);
  return flag ? `${value}, ${flag}` : value;
};

/** One result as a line: "Sodium 131 mmol/L, Low". */
export const labResultLine = (result: LabResult, words: Words = ENGLISH): string =>
  `${result.name} ${labReading(result, words)}`;
