import type { DisplayField, DisplayKind, DisplayUnit, ScanRow } from "@caretook/data/domain";
import type { UnitChoices, VitalFieldSpec, VitalReading, VitalType } from "@caretook/data/schema";
import type { QueuedDisplay } from "./displayQueue";

import { DISPLAY_FIELDS, displayReadings } from "@caretook/data/domain";
import { DEFAULT_UNITS, fromDisplay, vitalDetailsZSchema, VITALS } from "@caretook/data/schema";

// What the photos of devices' screens (displayQueue.ts) are in the shared check: a row a photo, its numbers as
// the check's values, and what a checked row saves. Pure: it draws nothing and asks the phone nothing.

/** A row's values: the device's numbers, and two no line shows as a number: which device, and its unit. */
export type CheckKey = "kind" | "unit" | DisplayField;
export type CheckValues = Partial<Record<CheckKey, string>>;

/** A row's `kind` while its photo is still read, and once read with no device named: the person says which. */
export const READING = "";
export const ASK = "?";

/** Each kind of device by the vital it reads: the names a person knows from the vitals form. */
export const VITAL_OF = {
  cuff: "bloodPressure",
  oximeter: "spo2",
  thermometer: "temperature",
  scale: "weight",
} as const satisfies Record<DisplayKind, VitalType>;

/** The lines of a row in the order they are drawn: a device's own, top to bottom. */
export const CHECK_FIELDS: readonly DisplayField[] = [
  "systolic",
  "diastolic",
  "spo2",
  "heartRate",
  "temperature",
  "weight",
];

/** Each number's own field of the vitals form: its hard limits judge what a person types. */
const SPECS: Record<DisplayField, [VitalType, VitalFieldSpec["key"]]> = {
  systolic: ["bloodPressure", "systolic"],
  diastolic: ["bloodPressure", "diastolic"],
  heartRate: ["heartRate", "value"],
  spo2: ["spo2", "value"],
  temperature: ["temperature", "value"],
  weight: ["weight", "value"],
};
export const specOf = (field: DisplayField): VitalFieldSpec => {
  const [type, key] = SPECS[field];
  return VITALS[type].fields.find((one) => one.key === key)!;
};

const KINDS = Object.keys(VITAL_OF) as DisplayKind[];
export const kindOf = (values: CheckValues): DisplayKind | null =>
  KINDS.find((kind) => kind === values.kind) ?? null;

/** Whether a row of this device has this line. */
export const hasField = (values: CheckValues, field: DisplayField): boolean => {
  const kind = kindOf(values);
  return !!kind && DISPLAY_FIELDS[kind].includes(field);
};

/** A typed number as one: a comma is a point where people write it so; anything else is no number. */
export const numberOf = (text: string | undefined): number | undefined => {
  const cut = text?.trim().replace(",", ".");
  if (!cut || !/^\d+(\.\d+)?$/.test(cut)) return undefined;
  return Number(cut);
};

const UNITS: readonly DisplayUnit[] = ["C", "F", "lb", "kg"];
/**
 * The unit a row's number is in: a temperature's by its size (no body is 60 in both), a weight's the one read or
 * picked, never guessed.
 */
export const unitOf = (values: CheckValues): DisplayUnit | undefined => {
  const said = UNITS.find((unit) => unit === values.unit);
  const kind = kindOf(values);
  if (kind === "thermometer") {
    // The number's size says it wherever there is a number, so a corrected number corrects its unit too (a read
    // 97.1 °F typed over as 37.1 is °C); the unit read stands only for a row with no number yet.
    const degrees = numberOf(values.temperature);
    if (degrees !== undefined) return degrees >= 60 ? "F" : "C";
    return said === "C" || said === "F" ? said : undefined;
  }
  return kind === "scale" && (said === "lb" || said === "kg") ? said : undefined;
};

/** The photo as the check's row. */
export function checkRow(one: QueuedDisplay): ScanRow<CheckKey> {
  const row = (values: CheckValues, unsure: CheckKey[] = []): ScanRow<CheckKey> => ({
    reading: { values, unsure },
    source: "",
  });
  if (one.state === "reading") return row({ kind: READING });
  if (one.state === "missed")
    // A device with no number read, tried or not: every one of its numbers is typed, beside the photo.
    return one.kind ? row({ kind: one.kind }, [...DISPLAY_FIELDS[one.kind]]) : row({ kind: ASK });
  const { values, look, unit } = one.named;
  const said: CheckValues = { kind: one.kind, ...(unit && { unit }) };
  for (const field of DISPLAY_FIELDS[one.kind]) {
    const value = values[field];
    if (value !== undefined) said[field] = String(value);
  }
  return row(said, [...look, ...(one.kind === "scale" && !unit ? (["unit"] as const) : [])]);
}

/**
 * The vital readings a checked row saves, by the vitals form's own rules: none while a needed number is
 * missing, a weight has no unit, or a number is one the form would refuse.
 */
export function checkReadings(values: CheckValues): VitalReading[] {
  const kind = kindOf(values);
  if (!kind) return [];
  const numbers: Partial<Record<DisplayField, number>> = {};
  for (const field of DISPLAY_FIELDS[kind]) {
    const value = numberOf(values[field]);
    // A line that holds something that is no number saves nothing: it is never left out unseen.
    if (value === undefined && values[field]?.trim()) return [];
    if (value !== undefined) numbers[field] = value;
  }
  const readings = displayReadings(kind, numbers, unitOf(values));
  return readings.length && vitalDetailsZSchema.safeParse({ readings }).success ? readings : [];
}

/** The units a row's numbers are typed in, as the vitals form's helpers take them. */
export const rowUnits = (values: CheckValues): UnitChoices => {
  const unit = unitOf(values);
  return {
    ...DEFAULT_UNITS,
    temperature: unit === "F" ? "f" : "c",
    weight: unit === "lb" ? "lb" : "kg",
  };
};

/**
 * Why a typed number can't be the row's: `order` (a bottom pressure not under the top one), or `range` (no
 * number, or outside the vitals form's hard limits for that field, in the row's unit). Null for one it takes.
 * `values` hold the typed number already.
 */
export function checkRefusal(key: CheckKey, value: string, values: CheckValues): "order" | "range" | null {
  if (key === "kind" || key === "unit") return null;
  const typed = numberOf(value);
  if (typed === undefined) return "range";
  const spec = specOf(key);
  if (spec.integer && !Number.isInteger(typed)) return "range";
  const inRange = (units: UnitChoices) => {
    const stored = fromDisplay(spec, typed, units);
    return stored >= spec.min - 1e-6 && stored <= spec.max + 1e-6;
  };
  // A weight with no unit yet may be in either.
  const fits =
    key === "weight" && !unitOf(values)
      ? inRange({ ...DEFAULT_UNITS, weight: "lb" }) || inRange({ ...DEFAULT_UNITS, weight: "kg" })
      : inRange(rowUnits(values));
  if (!fits) return "range";
  const top = numberOf(values.systolic);
  const bottom = numberOf(values.diastolic);
  if ((key === "systolic" || key === "diastolic") && top !== undefined && bottom !== undefined)
    return bottom < top ? null : "order";
  return null;
}

/** A row's numbers in a few characters ("128/82", "98%"), its heart rate apart; null while one it needs isn't there. */
export function numbersOf(values: CheckValues): string | null {
  const { systolic, diastolic, spo2, temperature, weight } = values;
  const kind = kindOf(values);
  if (kind === "cuff") return systolic && diastolic ? `${systolic}/${diastolic}` : null;
  if (kind === "oximeter") return spo2 ? `${spo2}%` : null;
  if (kind === "thermometer") return temperature ? `${temperature}°` : null;
  const unit = unitOf(values);
  return weight && unit ? `${weight} ${unit}` : null;
}

/** A photo's reading in a few characters, under its small picture; null where it needs a look. */
export const shortOf = (one: QueuedDisplay): string | null =>
  one.state === "read" ? numbersOf(checkRow(one).reading.values) : null;
