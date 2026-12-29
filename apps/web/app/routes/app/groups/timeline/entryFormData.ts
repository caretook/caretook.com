import type {
  Measure,
  Nutrients,
  NutritionDetails,
  NutritionTotals,
  Portion,
  TimelineEntryKind,
  TimelineEntryUpdateInput,
  UnitChoices,
  VitalReading,
  VitalType,
} from "@caretook/data/schema";

import {
  DEFAULT_UNITS,
  fromDisplay,
  knownNutrients,
  measureFromDisplay,
  measureToDisplay,
  unitChoicesZSchema,
  VITAL_TYPES,
  VITALS,
} from "@caretook/data/schema";
import { parseZonedDateTime } from "@internationalized/date";
import { formString } from "../../../../lib/core/form";
import { localTimeZone } from "../../../../lib/core/format";

/** DateTimeField's submitted value as ISO 8601 (UTC), or "" if it's missing or malformed. */
export const parseOccurredAt = (value: string) => {
  try {
    return parseZonedDateTime(value).toAbsoluteString();
  } catch {
    return "";
  }
};

const optional = (value: string) => value.trim() || null;

/** The units a form displayed (its hidden `units` field), or the defaults. */
export const parseUnits = (json: string): UnitChoices => {
  try {
    const parsed = unitChoicesZSchema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : DEFAULT_UNITS;
  } catch {
    return DEFAULT_UNITS;
  }
};

/** The name of one vital reading's input: `vital.0.type`, `vital.0.systolic`… */
export const vitalInputName = (index: number, key: string) => `vital.${index}.${key}`;

/**
 * The readings a vitals form submitted, converted from the user's units to
 * the stored ones. A blank number is `null`: fine for optional fields, and
 * the server explains it for required ones.
 */
const readingsFromForm = (form: FormData, units: UnitChoices): VitalReading[] => {
  const readings: VitalReading[] = [];
  for (let i = 0; form.has(vitalInputName(i, "type")); i++) {
    const type = formString(form, vitalInputName(i, "type")) as VitalType;
    if (!VITAL_TYPES.includes(type)) continue;
    const reading: Record<string, unknown> = { type };
    for (const field of VITALS[type].fields) {
      const raw = formString(form, vitalInputName(i, field.key)).trim();
      const value = raw === "" ? null : Number(raw);
      reading[field.key] = value === null || Number.isNaN(value) ? null : fromDisplay(field, value, units);
    }
    // Shaped by VITALS; the server validates the real shape.
    readings.push(reading as VitalReading);
  }
  return readings;
};

/** A stored (canonical) amount as its input shows it, in the user's unit; "" for none. */
export const amountInputValue = (measure: Measure, value: number | null | undefined, units: UnitChoices) =>
  typeof value === "number" ? String(measureToDisplay(measure, value, units)) : "";

/** The hidden input beside an amount's that holds the canonical value the form itself put there (stored or worked out). */
export const storedAmountName = (name: string) => `${name}Stored`;

/**
 * An amount typed in the user's unit, as the canonical value to store; null
 * when blank or not a number. Left as the form showed `stored`, it is that
 * value itself, so opening and saving never drifts by a rounding ("240 mL"
 * shown as 8.1 fl oz would come back as 239.5).
 */
export const amountFromInput = (
  measure: Measure,
  text: string,
  stored: number | null,
  units: UnitChoices,
): number | null => {
  const raw = text.trim();
  if (raw === "") return null;
  if (stored !== null && raw === amountInputValue(measure, stored, units)) return stored;
  const value = Number(raw);
  return Number.isNaN(value) ? null : measureFromDisplay(measure, value, units);
};

const amountFromForm = (form: FormData, name: string, measure: Measure, units: UnitChoices) => {
  const stored = formString(form, storedAmountName(name));
  return amountFromInput(measure, formString(form, name), stored === "" ? null : Number(stored), units);
};

/**
 * The totals beside the calories, from the form's hidden inputs: a key only for
 * what there is. An amount past its limit goes through as it is, so the save
 * refuses it rather than dropping it unsaid.
 */
const otherTotalsFromForm = (form: FormData): Omit<NutritionTotals, "energy"> => {
  const json = formString(form, "nutrients");
  const nutrients = json ? knownNutrients(JSON.parse(json) as Nutrients) : undefined;
  const serving = formString(form, "serving");
  const servings = formString(form, "servings");
  return {
    ...(nutrients && { nutrients }),
    ...(serving && { serving }),
    ...(servings && { servings: Number(servings) }),
  };
};

/**
 * A food or a drink, from the nutrition form: a food's portion (none chosen is
 * null, which the server refuses), a drink's volume in mL, optional energy in
 * kcal, and the other totals it holds; typed in the `units` the form showed.
 * A drink with no energy has no key for it, as one saved before it could.
 */
const nutritionFromForm = (form: FormData, units: UnitChoices): NutritionDetails => {
  const energy = amountFromForm(form, "energy", "energy", units);
  const others = otherTotalsFromForm(form);
  if (formString(form, "item") === "drink")
    return {
      item: "drink",
      // A blank amount is null; the server explains it.
      volume: amountFromForm(form, "volume", "volume", units) as number,
      ...(energy !== null && { energy }),
      ...others,
    };
  const portion = formString(form, "portion");
  return {
    item: "food",
    // None chosen is null; the server explains it.
    portion: (portion || null) as Portion,
    energy,
    ...others,
  };
};

/**
 * The entry fields an EntryForm submits. The server validates them again
 * (per kind); this only shapes the form into the API's input. `units` are
 * the ones the form showed, so vitals convert back correctly.
 */
export const entryContentFromForm = (form: FormData, units: UnitChoices) => {
  const kind = formString(form, "kind") as TimelineEntryKind;
  const severity = formString(form, "severity");
  const shared = {
    occurredAt: parseOccurredAt(formString(form, "occurredAt")),
    timeZone: localTimeZone(),
    title: optional(formString(form, "title")),
    body: optional(formString(form, "body")),
  };

  // Notes and events aren't made in a form (their text is their live
  // document), so anything but vitals or nutrition is a symptom; a wrong
  // kind's fields still fail validation.
  if (kind === "vital") return { kind, ...shared, details: { readings: readingsFromForm(form, units) } };
  if (kind === "nutrition") return { kind, ...shared, details: nutritionFromForm(form, units) };
  return {
    kind: "symptom" as const,
    ...shared,
    details: {
      // Easy mode's feelings scale names it "Feeling" when nothing is typed.
      name: formString(form, "symptomName").trim()
        ? formString(form, "symptomName")
        : formString(form, "symptomNameDefault"),
      severity: severity === "" ? null : Number(severity),
    },
  };
};

/** The same, as an update: content only (kind, group and recipient never change). */
export const entryUpdateFromForm = (form: FormData, units: UnitChoices): TimelineEntryUpdateInput => {
  const { kind: _kind, ...content } = entryContentFromForm(form, units);
  return content;
};
