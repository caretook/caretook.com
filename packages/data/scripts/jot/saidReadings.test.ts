import { describe, expect, test } from "vitest";
import { parseQuickEntry } from "../../src/db/schema/assistant/quickEntry";
import { CAST_CONTEXT } from "./phrases";
import { entriesOf } from "./score";

// Readings as a person says them to Jot's microphone (blood pressure, pulse, temperature, oxygen, weight,
// sugar), as dictation may write them: each line must draft the vital its words say. Every line is made up.
// A line Jot doesn't read yet is marked: it fails today and its mark goes when its rule is built.

type Want = Record<string, string>;
/** The kind of saying, how its numbers are written (digits, words, or bare of a label), the line, its readings. */
const SAID: [string, "digits" | "words" | "bare", string, Want][] = [
  ["bp", "digits", "Blood pressure 120 over 80", { bloodPressure: "120/80" }],
  ["bp", "bare", "120/80", { bloodPressure: "120/80" }],
  ["bp", "digits", "Blood pressure 120/80 pulse 72", { bloodPressure: "120/80", heartRate: "72" }],
  [
    "bp",
    "words",
    "Blood pressure one twenty over eighty pulse 72",
    { bloodPressure: "120/80", heartRate: "72" },
  ],
  ["bp", "digits", "BP 118 over 76", { bloodPressure: "118/76" }],
  ["bp", "digits", "Her blood pressure was 135 over 85 this morning", { bloodPressure: "135/85" }],
  ["bp", "words", "Blood pressure is one thirty five over eighty five", { bloodPressure: "135/85" }],
  ["bp", "digits", "Pressure 142 over 90", { bloodPressure: "142/90" }],
  ["bp", "digits", "BP was 128/82 heart rate 68", { bloodPressure: "128/82", heartRate: "68" }],
  [
    "bp",
    "digits",
    "His blood pressure is 110 over 70 and his pulse is 64",
    { bloodPressure: "110/70", heartRate: "64" },
  ],
  ["bp", "digits", "Top number 130 bottom number 85", { bloodPressure: "130/85" }],
  [
    "bp",
    "digits",
    "Blood pressure 120 over 80 with a pulse of 72",
    { bloodPressure: "120/80", heartRate: "72" },
  ],
  ["bp", "words", "Blood pressure a hundred and forty over ninety", { bloodPressure: "140/90" }],
  ["bp", "bare", "150 over 95", { bloodPressure: "150/95" }],
  ["hr", "digits", "Pulse 72", { heartRate: "72" }],
  ["hr", "digits", "Heart rate 88", { heartRate: "88" }],
  ["hr", "digits", "Her pulse was 64", { heartRate: "64" }],
  ["hr", "words", "Heart rate is seventy two", { heartRate: "72" }],
  ["hr", "digits", "Pulse is 80 beats per minute", { heartRate: "80" }],
  ["hr", "bare", "72 bpm", { heartRate: "72" }],
  ["temp", "digits", "Her temperature is 98.6", { temperature: "98.6" }],
  ["temp", "words", "Temp was ninety eight point six", { temperature: "98.6" }],
  ["temp", "digits", "Temperature 99.1", { temperature: "99.1" }],
  ["temp", "digits", "Temp 101.2 this morning", { temperature: "101.2" }],
  ["temp", "digits", "Temperature is 98.6°", { temperature: "98.6" }],
  ["temp", "bare", "98.6°F", { temperature: "98.6" }],
  ["temp", "digits", "She has a fever of 101", { temperature: "101" }],
  ["temp", "digits", "Temp 100.4 degrees", { temperature: "100.4" }],
  ["temp", "digits", "His temperature was 37.2 Celsius", { temperature: "99" }],
  ["temp", "words", "Temperature ninety nine point five", { temperature: "99.5" }],
  ["ox", "digits", "Oxygen 96", { spo2: "96" }],
  ["ox", "digits", "O2 96", { spo2: "96" }],
  ["ox", "digits", "Oxygen is 96%", { spo2: "96" }],
  ["ox", "words", "Her oxygen was ninety six", { spo2: "96" }],
  ["ox", "digits", "Oxygen level 94", { spo2: "94" }],
  ["ox", "digits", "O2 sat 97", { spo2: "97" }],
  ["ox", "digits", "Pulse ox 95", { spo2: "95" }],
  ["ox", "digits", "Oxygen saturation is 98%", { spo2: "98" }],
  ["ox", "digits", "Sats 93", { spo2: "93" }],
  ["wt", "words", "She weighs 172 and a half", { weight: "172.5" }],
  ["wt", "digits", "Weight 172.5", { weight: "172.5" }],
  ["wt", "digits", "Weight 165 pounds", { weight: "165" }],
  ["wt", "digits", "He weighs 180", { weight: "180" }],
  ["wt", "words", "Weight is one hundred sixty five pounds", { weight: "165" }],
  ["wt", "digits", "She weighed 142.6 this morning", { weight: "142.6" }],
  ["wt", "bare", "165 lbs", { weight: "165" }],
  ["wt", "digits", "Weight was 150.2 pounds", { weight: "150.2" }],
  ["glu", "digits", "Sugar 110 before breakfast", { bloodGlucose: "110" }],
  ["glu", "digits", "Blood sugar 110", { bloodGlucose: "110" }],
  ["glu", "digits", "Glucose 145", { bloodGlucose: "145" }],
  ["glu", "digits", "Her blood sugar was 132 after lunch", { bloodGlucose: "132" }],
  ["glu", "words", "Sugar was one ten", { bloodGlucose: "110" }],
  ["glu", "digits", "Blood sugar is 98 fasting", { bloodGlucose: "98" }],
  ["glu", "digits", "Sugars 180", { bloodGlucose: "180" }],
  ["glu", "digits", "Glucose is 126 mg/dL", { bloodGlucose: "126" }],
  ["glu", "digits", "Blood glucose 104", { bloodGlucose: "104" }],
  [
    "multi",
    "digits",
    "Blood pressure 120 over 80 pulse 72 oxygen 96",
    { bloodPressure: "120/80", heartRate: "72", spo2: "96" },
  ],
  [
    "multi",
    "digits",
    "Blood pressure 120 over 80 pulse 72 temperature 98.6",
    { bloodPressure: "120/80", heartRate: "72", temperature: "98.6" },
  ],
  ["multi", "digits", "Temp 98.6 oxygen 97 pulse 70", { temperature: "98.6", spo2: "97", heartRate: "70" }],
  ["multi", "digits", "Weight 172 blood sugar 110", { weight: "172", bloodGlucose: "110" }],
  [
    "multi",
    "digits",
    "Blood pressure 130 over 85, pulse 76, temperature 98.4, oxygen 95",
    { bloodPressure: "130/85", heartRate: "76", temperature: "98.4", spo2: "95" },
  ],
  [
    "multi",
    "digits",
    "Her blood pressure was 118 over 74 and her temperature was 99.1",
    { bloodPressure: "118/74", temperature: "99.1" },
  ],
  ["multi", "digits", "Pulse 72 and oxygen 96", { heartRate: "72", spo2: "96" }],
  ["multi", "digits", "Oxygen 96 heart rate 72", { spo2: "96", heartRate: "72" }],
  [
    "multi",
    "digits",
    "Sugar 110 and blood pressure 125 over 78",
    { bloodGlucose: "110", bloodPressure: "125/78" },
  ],
  [
    "multi",
    "digits",
    "BP 122 over 78 pulse 66 weight 168 temp 98.2 oxygen 97 sugar 105",
    {
      bloodPressure: "122/78",
      heartRate: "66",
      weight: "168",
      temperature: "98.2",
      spo2: "97",
      bloodGlucose: "105",
    },
  ],
  [
    "multi",
    "digits",
    "Temperature 98.6. Blood pressure 120 over 80. Pulse 72.",
    { temperature: "98.6", bloodPressure: "120/80", heartRate: "72" },
  ],
  [
    "multi",
    "words",
    "Blood pressure one twenty over eighty pulse seventy two oxygen ninety six",
    { bloodPressure: "120/80", heartRate: "72", spo2: "96" },
  ],
];

/** Lines Jot doesn't read yet, by why. */
const NOT_YET = new Set<string>([
  // A half said after the number: today it saves 172, the one wrong reading here.
  "She weighs 172 and a half",
  // A label Jot doesn't know.
  "Pressure 142 over 90",
  "Top number 130 bottom number 85",
  "Oxygen level 94",
  "Sugars 180",
  // No label at all ("120/80" alone reads).
  "150 over 95",
  // Numbers written as words. The iPhone's dictation doesn't write them so: on 36 machine-spoken clips in the
  // simulator it wrote digits every time, and "over" as a slash ("Pressure 142/90", "150/95", which read).
  ...SAID.filter(([, form, line]) => form === "words" && !/\d+ and a half/.test(line)).map(
    ([, , line]) => line,
  ),
]);

const readingsOf = (line: string) => {
  const got: Record<string, string[]> = {};
  const others: string[] = [];
  for (const entry of entriesOf(parseQuickEntry(line, CAST_CONTEXT))) {
    if (entry.kind === "vital")
      for (const [type, value] of Object.entries(entry.readings)) (got[type] ??= []).push(String(value));
    else others.push(entry.kind);
  }
  return { got, others };
};
const check = (line: string, want: Want) => {
  const { got, others } = readingsOf(line);
  expect(got).toEqual(Object.fromEntries(Object.entries(want).map(([type, value]) => [type, [value]])));
  // Nothing of the line is left over as an entry of another kind.
  expect(others).toEqual([]);
};

describe("readings as said", () => {
  test.each(SAID.filter(([, , line]) => !NOT_YET.has(line)))("%s, %s: %s", (_kind, _form, line, want) =>
    check(line, want),
  );
  test.fails.each(SAID.filter(([, , line]) => NOT_YET.has(line)))(
    "not read yet (%s, %s): %s",
    (_kind, _form, line, want) => check(line, want),
  );
});
