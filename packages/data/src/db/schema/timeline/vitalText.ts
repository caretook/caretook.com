import type { UnitChoices, VitalFieldSpec, VitalReading } from "./vitals";

import { vitalShort } from "../../../i18n/en/labels/vitals";
import { vitalText } from "../../../i18n/en/vitalText";
import { labelWords } from "../../../i18n/labelWords";
import { ENGLISH, type Words } from "../../../i18n/words";
import { fieldUnitLabel, toDisplay, VITALS } from "./vitals";

// How readings read, apart from their rules (vitals.ts), which the app's
// startup loads. Units are the user's choice and never translated.

/** A stored (canonical) value as a number in the user's unit, written as the words' locale writes it: "98.6". */
export const vitalNumber = (
  field: VitalFieldSpec,
  value: number,
  units: UnitChoices,
  words: Words = ENGLISH,
) => toDisplay(field, value, units).toLocaleString(words.locale, { maximumFractionDigits: 1 });

/** A number with its unit. "97%", "18/min" attach; "98.6 °F", "74 bpm" take a space. */
export const withUnit = (text: string, unit: string) =>
  unit === "" ? text : unit === "%" || unit.startsWith("/") ? `${text}${unit}` : `${text} ${unit}`;

/** One reading as short text: "BP 128/82 mmHg", "Temp 98.6 °F", "BM type 4". */
export const formatReading = (reading: VitalReading, units: UnitChoices, words: Words = ENGLISH): string => {
  const t = words.of(vitalText);
  const field = VITALS[reading.type].fields[0]!;
  const unit = fieldUnitLabel(field, units);
  const vital = labelWords({ vitalShort }, reading.type, words);
  const measured = (value: string) => t("reading.measured", { vital, value: withUnit(value, unit) });
  switch (reading.type) {
    case "bloodPressure":
      return measured(`${reading.systolic}/${reading.diastolic}`);
    case "bowelMovement":
      return reading.bristol == null ? vital : t("reading.bristol", { vital, type: reading.bristol });
    case "urineOutput":
      return reading.value == null
        ? t("reading.notMeasured", { vital })
        : measured(vitalNumber(field, reading.value, units, words));
    default:
      return measured(vitalNumber(field, reading.value, units, words));
  }
};
