import { expect, test } from "vitest";

import { parseQuickEntry, type QuickEntryContext } from "../../db/schema/assistant/quickEntry";

// A reading said with a half, and the names people say for oxygen and sugar. Every line is made up.

const context: QuickEntryContext = {
  now: new Date("2026-11-20T06:30:00.000Z"),
  timeZone: "America/Los_Angeles",
  units: { temperature: "f", weight: "kg", glucose: "mg/dL", volume: "mL", energy: "kcal" },
  medications: [
    { id: "0190a0a0-0000-7000-8000-000000000001", name: "Metformin", strength: "500 mg", dose: "1 tablet" },
  ],
  providers: [],
};
/** What a line would save: each reading's value, a dose's amount, any other entry's kind. */
const saves = (line: string) =>
  parseQuickEntry(line, context).parts.flatMap(({ readings: [top] }) =>
    top!.actions.flatMap((action): (number | string | null)[] =>
      action.type === "logVital"
        ? action.readings.map((reading) => ("value" in reading ? (reading.value ?? null) : null))
        : [action.type === "logDose" ? (action.amount ?? null) : top!.kind],
    ),
  );

test.each([
  ["She weighs 72 and a half", [72.5]],
  ["She weighs 72, and a half", [72.5]],
  ["She weighs 72 1/2", [72.5]],
  ["She weighs 72½ today", [72.5]],
  ["She weighs 72 and 1/2 kilos", [72.5]],
  ["Weight 72 kilos and a half", [72.5]],
  ["Weight 72kg and a half", [72.5]],
  ["She weighs 72 and a half without shoes", [72.5]],
  ["72 and a half kg", [72.5]],
  // Beside something else to log.
  ["Weight 72 and a half hr 70, slept 7 and a half hours", [72.5, 70, 7.5]],
  ["Weight 72 and a half O2 level 97", [72.5, 97]],
  ["Weight 72 and a half HR: 70", [72.5, 70]],
  ["Weight 72 and a half her pulse is 68", [72.5, 68]],
  ["Weight 72 and a half gave metformin", [72.5, "1 tablet"]],
  ["Weight 72 and a half, gave metformin", [72.5, "1 tablet"]],
  ["Weight 72 and a half an hour ago", [72.5]],
])("a half after a reading is saved with it: %s", (line, saved) => {
  expect(saves(line)).toEqual(saved);
});

test.each([
  ["Weight 72 and a half tablet of metformin", [72, "a half tablet"]],
  ["Pulse 72, 1/2 tablet metformin", [72, "1/2 tablet"]],
  ["Weight 72 at 8 and a half tablet of metformin", [72, "a half tablet"]],
  ["Weight 72 2 and a half hours ago", [72]],
  ["Weight 72 1/2/26", [72]],
  ["Weight 72, and a half cup of water", [72, "note"]],
  ["Weight 72, and half her lunch", [72, "note"]],
  // A pulse has no half, and "fever 3" is how bad it is.
  ["Pulse 72 and a half", [72, "note"]],
  ["Fever 3 and a half", ["symptom", "note"]],
])("another thing's half leaves the reading as it is: %s", (line, saved) => {
  expect(saves(line)).toEqual(saved);
});

test.each([
  "Weight 72 and a half sandwich",
  "Weight 72 and half her lunch",
  "Weight 72 and half an hour ago",
  "Weight 72 and a half metformin",
  "Weight 72 and a half, no sorry 73",
])("a line that may mean either is a note in its own words, no number guessed: %s", (line) => {
  const { parts } = parseQuickEntry(line, context);
  expect(parts.map((part) => [part.text, part.readings[0]!.kind])).toEqual([[line, "note"]]);
});

test("a line said to be a note keeps its words", () => {
  const [part] = parseQuickEntry("n: weight 72 and a half", context).parts;
  expect(part?.readings[0]?.actions).toMatchObject([{ title: "weight 72 and a half" }]);
});

test("a half past a reading's limit is refused as its decimal is, never saved without it", () => {
  const blocks = (line: string) =>
    parseQuickEntry(line, context).parts[0]!.readings[0]!.warnings.some((warning) => warning.blocking);
  expect(blocks("Slept 24 and a half hours")).toBe(true);
  expect(blocks("Slept 23 and a half hours")).toBe(false);
});

test.each([
  ["Oxygen level 94", "spo2", 94],
  ["Her O2 level is 94", "spo2", 94],
  ["Sugars 180", "bloodGlucose", 180],
  ["Her sugars were 180 this morning", "bloodGlucose", 180],
  ["Blood sugar level 126", "bloodGlucose", 126],
  ["Glucose level is 126", "bloodGlucose", 126],
])("%s is a reading with nothing left over", (line, type, value) => {
  const { parts } = parseQuickEntry(line, context);
  expect(parts.map((part) => part.readings[0]!.actions)).toMatchObject([
    [{ type: "logVital", readings: [{ type, value }], note: null }],
  ]);
});

test.each(["Her oxygen levels are fine", "Sugars are high", "Cut down on sugars"])(
  "%s has no number and stays a note",
  (line) => {
    expect(saves(line)).toEqual(["note"]);
  },
);
