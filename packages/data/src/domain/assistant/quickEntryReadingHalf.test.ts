import { expect, test } from "vitest";

import { parseQuickEntry, type QuickEntryContext } from "../../db/schema/assistant/quickEntry";

// A reading said with a half. Every line is made up.

const context: QuickEntryContext = {
  now: new Date("2026-11-20T06:30:00.000Z"),
  timeZone: "America/Los_Angeles",
  units: { temperature: "f", weight: "kg", glucose: "mg/dL", volume: "mL", energy: "kcal" },
  medications: [
    { id: "0190a0a0-0000-7000-8000-000000000001", name: "Metformin", strength: "500 mg", dose: "1 tablet" },
  ],
  providers: [],
};
/** All a line is read as: what each part would save, when, and what stops or warns of it. */
const read = (line: string) =>
  parseQuickEntry(line, context).parts.map(({ readings: [top] }) => ({
    kind: top!.kind,
    actions: top!.actions,
    warnings: top!.warnings,
  }));

test.each([
  ["She weighs 72 and a half", "She weighs 72.5"],
  ["She weighs 72 and a half.", "She weighs 72.5."],
  ["Weight 72kg and a half", "Weight 72.5kg"],
  ["Weight 72 and a half kg today", "Weight 72.5 kg today"],
  ["weight72 and a half", "weight72.5"],
  ["Temp 99 and a half °F at 8", "Temp 99.5 °F at 8"],
  ["She weighs 72 and a half without shoes", "She weighs 72.5 without shoes"],
  ["Weight 72 and a half an hour ago", "Weight 72.5 an hour ago"],
  ["Slept 24 and a half hours", "Slept 24.5 hours"],
  ["Slept 24 and a half hours total", "Slept 24.5 hours total"],
  ["Weight 72 and a half pounds fully clothed", "Weight 72.5 pounds fully clothed"],
  ["Weight 72 and a half 30 minutes ago", "Weight 72.5 30 minutes ago"],
  ["She weighs 72 and a half right now", "She weighs 72.5 right now"],
  ["Slept 24 and a half hours total", "Slept 24.5 hours total"],
  ["Weight 72 and a half pounds fully clothed", "Weight 72.5 pounds fully clothed"],
  ["Weight 72 and a half 30 minutes ago", "Weight 72.5 30 minutes ago"],
  ["She weighs 72 and a half right now", "She weighs 72.5 right now"],
  // Beside something else to log.
  ["Weight 72 and a half hr 70, slept 7 and a half hours", "Weight 72.5 hr 70, slept 7.5 hours"],
  ["Weight 72 and a half O2 sat 97", "Weight 72.5 O2 sat 97"],
  ["Weight 72 and a half her pulse is 68", "Weight 72.5 her pulse is 68"],
  ["Weight 72 and a half, metformin at 8", "Weight 72.5, metformin at 8"],
  ["Weight 72 and a half gave metformin", "Weight 72.5 gave metformin"],
  [
    "Weight 72 and a half at 8 and a half tablet of metformin",
    "Weight 72.5 at 8 and a half tablet of metformin",
  ],
  // Beside a correction, its own or another part's.
  ["Weight 72 and a half, no sorry 73", "Weight 72.5, no sorry 73"],
  ["Weight 72 and a half, no sorry 73 and a half", "Weight 72.5, no sorry 73.5"],
  ["Weight 72, no sorry 73 and a half", "Weight 72, no sorry 73.5"],
  ["Weight 72 and a half, no sorry 73 and a half", "Weight 72.5, no sorry 73.5"],
  ["Weight 72, no sorry 73 and a half", "Weight 72, no sorry 73.5"],
  ["Gave metformin at 8, no sorry 9\nWeight 72 and a half", "Gave metformin at 8, no sorry 9\nWeight 72.5"],
])("%s reads as its decimal does", (said, decimal) => {
  expect(read(said)).toEqual(read(decimal));
});

test("the half is in what is saved", () => {
  expect(read("She weighs 72 and a half")[0]!.actions).toMatchObject([
    { type: "logVital", readings: [{ type: "weight", value: 72.5 }], note: null },
  ]);
});

/** Each part's reading or dose amount, else its kind. */
const saves = (line: string) =>
  read(line).flatMap(({ kind, actions }) =>
    actions.flatMap((action): (number | string | null)[] =>
      action.type === "logVital"
        ? action.readings.map((reading) => ("value" in reading ? (reading.value ?? null) : null))
        : [action.type === "logDose" ? (action.amount ?? null) : kind],
    ),
  );
test.each([
  ["Weight 72 and a half tablet of metformin", [72, "a half tablet"]],
  ["Weight 72 kg and a half tablet of metformin", [72, "a half tablet"]],
  ["Weight 72 at 8 and a half tablet of metformin", [72, "a half tablet"]],
  ["Weight 72 and a half 500 mg tablet of metformin", [72, "note"]],
  ["Weight 72 and a half (500 mg) tablet of metformin", [72, "note"]],
  ["Weight 72 and a half blood pressure pill", [72, "note"]],
  ["Weight 72, and half her lunch", [72, "note"]],
  ["Weight 72 and a half cup of water", [72, "note"]],
  ["Weight 72 2 and a half hours ago", [72]],
  ["Weight 72 1/2/26", [72]],
  ["Pulse 72 and a half", [72, "note"]],
  // How bad the fever is, not a temperature.
  ["Fever 3 and a half", ["symptom", "note"]],
])("a half that may be another thing's is never written into the reading: %s", (line, saved) => {
  expect(saves(line)).toEqual(saved);
});

test("a note keeps its words", () => {
  expect(read("n: weight 72 and a half")[0]!.actions).toMatchObject([{ title: "weight 72 and a half" }]);
});
