import { expect, test } from "vitest";

import { parseQuickEntry, type QuickEntryContext } from "../../db/schema/assistant/quickEntry";

// The everyday names of oxygen and sugar readings (B-4755). Every line is made up.

const context: QuickEntryContext = {
  now: new Date("2026-11-20T06:30:00.000Z"),
  timeZone: "America/Los_Angeles",
  units: { temperature: "f", weight: "kg", glucose: "mg/dL", volume: "mL", energy: "kcal" },
  medications: [
    { id: "0190a0a0-0000-7000-8000-000000000001", name: "Metformin", strength: "500 mg", dose: "1 tablet" },
  ],
  providers: [],
};
const read = (line: string) => parseQuickEntry(line, context).parts.map((part) => part.readings[0]!);

test.each([
  ["Oxygen level 94", "spo2", 94],
  ["Her O2 level is 94", "spo2", 94],
  ["Oxygen levels were 94", "spo2", 94],
  ["Sugars 180", "bloodGlucose", 180],
  ["Her sugars were 180 this morning", "bloodGlucose", 180],
  ["Blood sugars are 180", "bloodGlucose", 180],
  ["Blood sugar level 126", "bloodGlucose", 126],
  ["Glucose level is 126", "bloodGlucose", 126],
])("%s is that reading, with nothing left over", (line, type, value) => {
  expect(read(line).map((reading) => reading.actions)).toMatchObject([
    [{ type: "logVital", readings: [{ type, value }], note: null }],
  ]);
});

test.each([
  "Her oxygen levels are fine",
  "Sugars are high",
  "Cut down on sugars",
  "Cookies have 12 g of sugars",
  "Total sugars 15 g",
  "Ask about her glucose levels at 3",
])("%s has no reading's number and stays a note", (line) => {
  expect(read(line).map((reading) => reading.kind)).toEqual(["note"]);
});

test("two readings joined by 'and' are both read, beside a dose", () => {
  expect(read("Sugars were 180 and oxygen level 94, gave metformin").map((r) => r.actions)).toMatchObject([
    [
      {
        type: "logVital",
        readings: [
          { type: "bloodGlucose", value: 180 },
          { type: "spo2", value: 94 },
        ],
      },
    ],
    [{ type: "logDose", amount: "1 tablet" }],
  ]);
});
