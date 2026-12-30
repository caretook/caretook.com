import type { UnitChoices, UnitFor, VitalType } from "../../db/schema/timeline/vitals";

// The words quick entry reads as vitals: keywords that name one and units that
// say how it was measured. Kept off the domain entry point (index.ts), so
// the parser and its tests share them without widening the package's exports.

/** Vital keywords (longest first within a type), lowercase words. */
export const VITAL_WORDS: [string[], VitalType][] = [
  [["blood", "pressure"], "bloodPressure"],
  [["bp"], "bloodPressure"],
  [["b/p"], "bloodPressure"],
  [["heart", "rate"], "heartRate"],
  [["heartrate"], "heartRate"],
  [["hr"], "heartRate"],
  [["pulse", "ox"], "spo2"],
  [["pulse"], "heartRate"],
  [["temperature"], "temperature"],
  [["temp"], "temperature"],
  [["fever"], "temperature"],
  [["oxygen", "saturation"], "spo2"],
  [["oxygen", "sat"], "spo2"],
  [["oxygen", "sats"], "spo2"],
  [["o2", "sat"], "spo2"],
  [["o2", "sats"], "spo2"],
  [["oxygen", "level"], "spo2"],
  [["oxygen", "levels"], "spo2"],
  [["o2", "level"], "spo2"],
  [["o2", "levels"], "spo2"],
  [["oxygen"], "spo2"],
  [["spo2"], "spo2"],
  [["sp02"], "spo2"],
  [["sats"], "spo2"],
  [["sat"], "spo2"],
  [["o2"], "spo2"],
  [["respiratory", "rate"], "respiratoryRate"],
  [["breathing", "rate"], "respiratoryRate"],
  [["resp", "rate"], "respiratoryRate"],
  [["respirations"], "respiratoryRate"],
  [["breaths"], "respiratoryRate"],
  [["resp"], "respiratoryRate"],
  [["rr"], "respiratoryRate"],
  [["weight"], "weight"],
  [["weighs"], "weight"],
  [["weighed"], "weight"],
  [["wt"], "weight"],
  [["blood", "sugar", "level"], "bloodGlucose"],
  [["blood", "sugar"], "bloodGlucose"],
  [["blood", "glucose", "level"], "bloodGlucose"],
  [["blood", "glucose"], "bloodGlucose"],
  [["blood", "sugars"], "bloodGlucose"],
  [["sugar", "level"], "bloodGlucose"],
  [["sugar", "levels"], "bloodGlucose"],
  [["sugar"], "bloodGlucose"],
  [["sugars"], "bloodGlucose"],
  [["glucose", "level"], "bloodGlucose"],
  [["glucose"], "bloodGlucose"],
  [["bg"], "bloodGlucose"],
  [["bs"], "bloodGlucose"],
  [["bgl"], "bloodGlucose"],
  [["cbg"], "bloodGlucose"],
  [["bowel", "movement"], "bowelMovement"],
  [["bowels"], "bowelMovement"],
  [["bowel"], "bowelMovement"],
  [["bm"], "bowelMovement"],
  [["stool"], "bowelMovement"],
  [["poop"], "bowelMovement"],
  [["pooped"], "bowelMovement"],
  [["urine", "output"], "urineOutput"],
  [["urine"], "urineOutput"],
  [["urinated"], "urineOutput"],
  [["pee"], "urineOutput"],
  [["peed"], "urineOutput"],
  [["voided"], "urineOutput"],
  [["uo"], "urineOutput"],
  [["slept"], "sleep"],
  [["sleep"], "sleep"],
];

export const UNIT_WORDS: Record<
  string,
  { measure: keyof UnitChoices; unit: UnitFor<keyof UnitChoices> } | { fixed: VitalType[] }
> = {
  f: { measure: "temperature", unit: "f" },
  "°f": { measure: "temperature", unit: "f" },
  fahrenheit: { measure: "temperature", unit: "f" },
  c: { measure: "temperature", unit: "c" },
  "°c": { measure: "temperature", unit: "c" },
  celsius: { measure: "temperature", unit: "c" },
  "°": { fixed: ["temperature"] },
  degrees: { fixed: ["temperature"] },
  kg: { measure: "weight", unit: "kg" },
  kgs: { measure: "weight", unit: "kg" },
  kilo: { measure: "weight", unit: "kg" },
  kilos: { measure: "weight", unit: "kg" },
  lb: { measure: "weight", unit: "lb" },
  lbs: { measure: "weight", unit: "lb" },
  pound: { measure: "weight", unit: "lb" },
  pounds: { measure: "weight", unit: "lb" },
  "mg/dl": { measure: "glucose", unit: "mg/dL" },
  mgdl: { measure: "glucose", unit: "mg/dL" },
  mmol: { measure: "glucose", unit: "mmol/L" },
  "mmol/l": { measure: "glucose", unit: "mmol/L" },
  ml: { measure: "volume", unit: "mL" },
  mls: { measure: "volume", unit: "mL" },
  cc: { measure: "volume", unit: "mL" },
  oz: { measure: "volume", unit: "fl oz" },
  floz: { measure: "volume", unit: "fl oz" },
  bpm: { fixed: ["heartRate", "respiratoryRate"] },
  "%": { fixed: ["spo2"] },
  mmhg: { fixed: ["bloodPressure"] },
  h: { fixed: ["sleep"] },
  hr: { fixed: ["sleep"] },
  hrs: { fixed: ["sleep"] },
  hour: { fixed: ["sleep"] },
  hours: { fixed: ["sleep"] },
  "/min": { fixed: ["respiratoryRate"] },
};

/** The unit each vital is measured in, where a person picks one. */
export const MEASURE_OF: Partial<Record<VitalType, keyof UnitChoices>> = {
  temperature: "temperature",
  weight: "weight",
  bloodGlucose: "glucose",
  urineOutput: "volume",
};
/** Whether a word is a unit of this vital's. */
export const isUnitOf = (type: VitalType, word: string) => {
  const spec = Object.hasOwn(UNIT_WORDS, word) ? UNIT_WORDS[word] : undefined;
  if (!spec) return false;
  return "fixed" in spec ? spec.fixed.includes(type) : MEASURE_OF[type] === spec.measure;
};

/** Words and marks between a vital's label and its value: "sugars were about 180". */
export const VALUE_LINKS: ReadonlySet<string> = new Set([
  ...[":", "=", "-", "~"],
  ...["is", "was", "are", "were", "of", "about", "around"],
]);

/** The sugar unit whose first half is a dose's, as written or said: "mg/dL", "milligrams per deciliter". */
export const SUGAR_PER_VOLUME = /(?:mg|milligrams?)\s*(?:\/|\b(?:per|a)\b)\s*(?:dl|decilit(?:er|re)s?)\b/gi;

/** Units that say which vital a number is, without a keyword ("65 kg", "72 bpm", "99.1°F"). */
export const IMPLYING_UNITS: Record<string, VitalType> = {
  kg: "weight",
  kgs: "weight",
  lb: "weight",
  lbs: "weight",
  pounds: "weight",
  bpm: "heartRate",
  "°f": "temperature",
  "°c": "temperature",
  fahrenheit: "temperature",
  celsius: "temperature",
  "mg/dl": "bloodGlucose",
  mgdl: "bloodGlucose",
  mmol: "bloodGlucose",
  "mmol/l": "bloodGlucose",
};
