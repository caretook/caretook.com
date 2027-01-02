import { describe, expect, test } from "vitest";

import { parseQuickEntry, type QuickEntryContext } from "../../db/schema/assistant/quickEntry";

// Two medicines said given in one breath, one of them not the group's: each keeps the words it was said with.

const NOW = "2026-11-20T18:30:00.000Z";
const EIGHT = "2026-11-20T16:00:00.000Z";
const context: QuickEntryContext = {
  now: new Date(NOW),
  timeZone: "America/Los_Angeles",
  units: { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL", energy: "kcal" },
  medications: ["Metoprolol", "Metformin"].map((name) => ({
    id: name,
    name,
    strength: null,
    dose: "1 tablet",
  })),
  providers: [],
  isMedicine: (name) => ["lisinopril", "tylenol", "vitamin c"].includes(name.toLowerCase()),
};
/** Each part as its dose ("Metoprolol given") or its note's words. */
const read = (line: string, over: Partial<QuickEntryContext> = {}) =>
  parseQuickEntry(line, { ...context, ...over }).parts.map((part) => {
    const action = part.readings[0]!.actions[0]!;
    if (action.type === "logDose") return `${action.medicationId} ${action.status}`;
    return action.type === "addNote" ? action.title : action.type;
  });
const times = (line: string) =>
  parseQuickEntry(line, context).parts.map((part) => {
    const action = part.readings[0]!.actions[0]!;
    return "occurredAt" in action ? action.occurredAt : null;
  });

describe("a medicine the group doesn't have, said with one of theirs", () => {
  test.each([
    [
      "She took her metoprolol and lisinopril with breakfast",
      ["Metoprolol given", "She took lisinopril with breakfast"],
    ],
    ["gave metoprolol, 2 tylenol at 9", ["Metoprolol given", "gave 2 tylenol at 9"]],
    ["Skipped metoprolol and lisinopril", ["Metoprolol skipped", "Skipped lisinopril"]],
    ["Did not give metoprolol and lisinopril", ["Metoprolol skipped", "Did not give lisinopril"]],
    ["She had her metoprolol and vitamin C", ["Metoprolol given", "She had vitamin C"]],
    [
      "She took her metoprolol, metformin and lisinopril with breakfast",
      ["Metoprolol given", "Metformin given", "She took lisinopril with breakfast"],
    ],
    [
      "Gave metoprolol and tylenol before running errands",
      ["Metoprolol given", "Gave tylenol before running errands"],
    ],
    [
      "Gave metoprolol and tylenol before we ran out of milk",
      ["Metoprolol given", "Gave tylenol before we ran out of milk"],
    ],
    [
      "Gave metoprolol and tylenol with water ready for bed",
      ["Metoprolol given", "Gave tylenol with water ready for bed"],
    ],
    ["Gave metoprolol and tylenol at the pharmacy", ["Metoprolol given", "Gave tylenol at the pharmacy"]],
    // One of theirs after it is still a dose.
    ["Gave metoprolol, lisinopril and metformin", ["Metoprolol given", "Gave lisinopril", "Metformin given"]],
    ["She took lisinopril and metoprolol", ["She took lisinopril", "Metoprolol given"]],
  ])("%s", (line, parts) => {
    expect(read(line)).toEqual(parts);
  });

  test("was given when the first was, unless it says when", () => {
    expect(times("She took metoprolol at 8 and lisinopril")).toEqual([EIGHT, EIGHT]);
    expect(times("Gave metoprolol and lisinopril with lunch")).toEqual([NOW, NOW]);
  });

  test.each([
    "Gave metoprolol and lisinopril at 8",
    "She took lisinopril and metoprolol at 8",
    "She took metformin and metoprolol at 8",
  ])("shares a time that ends the list: %s", (line) => {
    expect(times(line)).toEqual([EIGHT, EIGHT]);
  });

  test.each([
    "She took her lisinopril, metformin and metoprolol at 8",
    "She took her metformin, metoprolol and lisinopril at 8",
    "Gave metformin, metoprolol, and lisinopril at 8",
    "Gave metformin, metoprolol, lisinopril at 8",
    "Gave metformin, lisinopril, metoprolol at 8",
    "Gave lisinopril, 2 metformin, metoprolol 25 mg at 8",
    "Skipped metformin, lisinopril, metoprolol at 8",
  ])("shares it across the commas of one list: %s", (line) => {
    expect(times(line)).toEqual([EIGHT, EIGHT, EIGHT]);
  });

  test.each([
    "Gave metformin with lunch, metoprolol and lisinopril at 8",
    "Gave metformin, gave metoprolol and lisinopril at 8",
  ])("but not with one told in its own way: %s", (line) => {
    expect(times(line)).toEqual([NOW, EIGHT, EIGHT]);
  });

  test.each([
    // Of two the first may be now.
    ["Gave metformin, metoprolol at 8", [NOW, EIGHT]],
    ["Gave metformin with lunch, metoprolol, lisinopril at 8", [NOW, NOW, EIGHT]],
    ["Gave metformin, gave metoprolol, lisinopril at 8", [NOW, NOW, EIGHT]],
    ["Gave metformin, skipped metoprolol, lisinopril at 8", [NOW, NOW, EIGHT]],
    ["Gave metformin at 8, metoprolol, lisinopril at 9", [EIGHT, NOW, "2026-11-20T17:00:00.000Z"]],
    ["Skipped metformin, gave metoprolol, lisinopril, tylenol at 8", [NOW, EIGHT, EIGHT, EIGHT]],
    ["Gave metformin, gave metoprolol, lisinopril, tylenol at 8", [NOW, EIGHT, EIGHT, EIGHT]],
    // The same one twice at one time would be one dose.
    ["Gave metformin, metoprolol, metformin at 8", [NOW, NOW, EIGHT]],
  ])("nor do commas alone join these: %s", (line, all) => {
    expect(times(line)).toEqual(all);
  });
});

test.each([
  ["Gave metoprolol and a bath", ["Metoprolol given", "a bath"]],
  ["Gave metoprolol and she slept", ["Metoprolol given", "she slept"]],
  ["Gave metoprolol and tylenol refill ordered", ["Metoprolol given", "tylenol refill ordered"]],
  ["Gave metoprolol and tylenol ran out", ["Metoprolol given", "tylenol ran out"]],
  ["Gave metoprolol, tylenol now out of stock", ["Metoprolol given", "tylenol now out of stock"]],
  [
    "Gave metoprolol and tylenol at the pharmacy ready for pickup",
    ["Metoprolol given", "tylenol at the pharmacy ready for pickup"],
  ],
  [
    "Gave metoprolol and tylenol at the pharmacy to be picked up",
    ["Metoprolol given", "tylenol at the pharmacy to be picked up"],
  ],
  [
    "Gave metoprolol and tylenol at the pharmacy waiting for us",
    ["Metoprolol given", "tylenol at the pharmacy waiting for us"],
  ],
  // The first's verb is not its, past one of theirs that went another way.
  ["Gave metoprolol, not metformin and lisinopril", ["Metoprolol given", "Metformin skipped", "lisinopril"]],
  // Its own verb is not the first's.
  ["Gave metoprolol, metformin refused, lisinopril", ["Metoprolol given", "Metformin refused", "lisinopril"]],
  // What to do, not what was done.
  ["Take lisinopril and metoprolol", ["Take lisinopril and metoprolol"]],
])("words that say no other medicine was given stay as they are: %s", (line, parts) => {
  expect(read(line)).toEqual(parts);
});
