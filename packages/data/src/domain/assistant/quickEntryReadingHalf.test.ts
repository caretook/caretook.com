import { describe, expect, test } from "vitest";

import { parseQuickEntry, type QuickEntryContext } from "../../db/schema/assistant/quickEntry";

// A reading said with a half, and the names people say for oxygen and sugar. Every line is made up.

const MET = "0190a0a0-0000-7000-8000-000000000001";
const context: QuickEntryContext = {
  now: new Date("2026-11-20T06:30:00.000Z"),
  timeZone: "America/Los_Angeles",
  units: { temperature: "f", weight: "kg", glucose: "mg/dL", volume: "mL", energy: "kcal" },
  medications: [{ id: MET, name: "Metformin", strength: "500 mg", dose: "1 tablet" }],
  providers: [],
};
/** Every reading's value in the text, in order. */
const values = (text: string) =>
  parseQuickEntry(text, context).parts.flatMap(({ readings: [top] }) =>
    top!.actions.flatMap((action) =>
      action.type === "logVital"
        ? action.readings.map((reading) => ("value" in reading ? reading.value : null))
        : [],
    ),
  );
/** The one part a line reads as: its readings, and what is left over as its note. */
const read = (line: string) => {
  const { parts } = parseQuickEntry(line, context);
  const action = parts[0]?.readings[0]?.actions[0];
  expect(parts, line).toHaveLength(1);
  return action?.type === "logVital" ? { readings: action.readings, note: action.note ?? null } : null;
};

describe("a half after a reading", () => {
  test.each([
    ["She weighs 72 and a half", 72.5],
    ["She weighs 72, and a half", 72.5],
    ["She weighs 72 1/2", 72.5],
    ["She weighs 72½ today", 72.5],
    ["She weighs 72 and 1/2 kilos", 72.5],
    ["She weighs 72 kilos and a half", 72.5],
    ["Weight 72 and a half fasting", 72.5],
  ])("is saved with it: %s", (line, value) => {
    expect(read(line)?.readings).toEqual([{ type: "weight", value }]);
  });

  test("is each reading's own, with another beside it or on the next line", () => {
    expect(values("Weight 72 and a half hr 70, slept 7 and a half hours")).toEqual([72.5, 70, 7.5]);
    expect(values("Weight 72 1/2 pulse 64\nSlept 7 1/2 hours")).toEqual([72.5, 64, 7.5]);
    expect(values("Sats 95 and weight 72 and a half")).toEqual([95, 72.5]);
  });

  test.each([
    // A dose's half, a time's, a date's and a note's.
    "Weight 72 and a half tablet of metformin",
    "Pulse 72, 1/2 tablet metformin",
    "Gave metformin one and a half tablets",
    "Pulse 72 an hour and a half ago",
    "Weight 72 2 and a half hours ago",
    "Weight 72 1/2/26",
    "Walked 2 and a half miles",
    "n: weight 72 and a half",
    // A half of something named is that thing's.
    "Weight 72, and a half cup of water",
    "Weight 72 and a half sandwich",
    "Weight 72 and half of her lunch",
    "Weight 72 and a half hour walk",
    // No pulse has a half: it stays a reading that can be saved.
    "Pulse 72 and a half",
  ])("is left where it is no reading's: %s", (line) => {
    // What is read is said in each part's own words: none has the half written in.
    expect(parseQuickEntry(line, context).parts.map(({ text }) => text)).not.toContainEqual(
      expect.stringMatching(/\d\.5/),
    );
    expect(values(line).filter((value) => value !== null && !Number.isInteger(value))).toEqual([]);
  });
});

test.each([
  ["Oxygen level 94", "spo2", 94],
  ["Her O2 level is 94", "spo2", 94],
  ["Sugars 180", "bloodGlucose", 180],
  ["Her sugars were 180 this morning", "bloodGlucose", 180],
  ["Blood sugar level 126", "bloodGlucose", 126],
  ["Glucose level is 126", "bloodGlucose", 126],
])("%s is a reading with nothing left over", (line, type, value) => {
  expect(read(line)).toEqual({ readings: [{ type, value }], note: null });
});

test.each(["Her oxygen levels are fine", "Sugars are high", "Cut down on sugars"])(
  "%s has no number and stays a note",
  (line) => {
    expect(parseQuickEntry(line, context).parts[0]?.readings[0]?.kind).toBe("note");
  },
);
