import { expect, test } from "vitest";
import { parseQuickEntry } from "../../src/db/schema/assistant/quickEntry";
import { CAST_CONTEXT } from "./phrases";
import { entriesOf } from "./score";

// Readings as a person says them to Jot's microphone (blood pressure, pulse, temperature, oxygen, weight,
// sugar), as dictation writes them: each line must draft the vital its words say, one or two lines a kind.
// Every line is made up.

type Want = Record<string, string>;
const SAID: [string, Want][] = [
  ["Blood pressure 120 over 80 with a pulse of 72", { bloodPressure: "120/80", heartRate: "72" }],
  ["120/80", { bloodPressure: "120/80" }],
  ["Her pulse was 64", { heartRate: "64" }],
  ["72 bpm", { heartRate: "72" }],
  ["She has a fever of 101", { temperature: "101" }],
  ["98.6°F", { temperature: "98.6" }],
  ["His temperature was 37.2 Celsius", { temperature: "99" }],
  ["Oxygen level 94", { spo2: "94" }],
  ["Pulse ox 95", { spo2: "95" }],
  ["She weighed 142.6 this morning", { weight: "142.6" }],
  ["165 lbs", { weight: "165" }],
  ["Sugars 180", { bloodGlucose: "180" }],
  ["Glucose is 126 mg/dL", { bloodGlucose: "126" }],
  [
    "Her blood pressure was 118 over 74 and her temperature was 99.1",
    { bloodPressure: "118/74", temperature: "99.1" },
  ],
  [
    "Temperature 98.6. Blood pressure 120 over 80. Pulse 72.",
    { temperature: "98.6", bloodPressure: "120/80", heartRate: "72" },
  ],
  [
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
];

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

test.each(SAID)("a reading as said: %s", (line, want) => check(line, want));
