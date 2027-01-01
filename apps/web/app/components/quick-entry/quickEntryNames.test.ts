import type { QuickEntryContext } from "@caretook/data/schema";

import { readFileSync } from "node:fs";
import { parseQuickEntry } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import { newMedicineNames } from "~/lib/assistant/whoseMedicine";
import { listedNames, nameLists } from "~/lib/medications/drugNames";

// A medication to add, by its name on the app's own long list: which is offered first, and what a name near one says.

const file = readFileSync(new URL("../../lib/medications/data/drugNames.txt", import.meta.url), "utf8");
const lists = nameLists(listedNames(file));
const context: QuickEntryContext = {
  now: new Date("2027-01-01T15:00:00Z"),
  timeZone: "America/New_York",
  units: { temperature: "F", weight: "lb", glucose: "mg/dL" },
  medications: [],
  providers: [],
  passes: [],
  newMedicines: newMedicineNames(lists, [{ name: "Acetaminophen 500 mg" }]),
} as unknown as QuickEntryContext;
const read = (line: string) => {
  const { parts } = parseQuickEntry(line, context);
  expect(parts).toHaveLength(1);
  return parts[0]!.readings;
};
const offered = (line: string) => read(line).find((one) => one.newItem);

describe("a medication to add, by its listed name", () => {
  it.each([
    ["started metformin", { name: "Metformin", strength: null, directions: null }],
    ["started metformin twice a day", { name: "Metformin", directions: "twice a day" }],
    ["started on Eliquis 5 mg twice a day", { name: "Eliquis", strength: "5 mg", directions: "twice a day" }],
    ["metformin 500 mg", { name: "Metformin", strength: "500 mg", directions: null }],
    // Its "daily" makes no repeating todo of it.
    ["atorvastatin 20 mg daily", { name: "Atorvastatin", strength: "20 mg", directions: "daily" }],
    [
      "gabapentin 300 mg capsule at bedtime",
      { name: "Gabapentin", form: "capsule", directions: "at bedtime" },
    ],
  ])("%s: first, as one to add", (line, draft) => {
    expect(read(line)[0]?.newItem).toMatchObject(draft);
  });

  it.each(["metformin", "potassium 4.2 mEq/L", "started walking"])("%s: offered, after the note", (line) => {
    expect(read(line)[0]?.kind).toBe("note");
    expect(offered(line)).toBeDefined();
  });

  it.each([
    "gave metformin 500 mg",
    "metformin 500 mg at 8am",
    "stopped metformin",
    "honey twice a day",
    "call pharmacy daily",
    // The group's, by another name.
    "tylenol 500 mg",
  ])("%s: none to add", (line) => {
    expect(offered(line)).toBeUndefined();
  });

  it("keeps a name near a listed one as typed, and says which it may be", () => {
    const near = offered("new med metformn 500 mg");
    expect(near?.newItem).toMatchObject({ name: "Metformn" });
    expect(near?.warnings).toEqual([
      { message: "Not on our medicine list. Did you mean Metformin?", blocking: false },
    ]);
    expect(offered("new med metformin 500 mg")?.warnings).toEqual([]);
    expect(offered("new med Tylenol")?.warnings).toEqual([]);
    expect(offered("new med Examplol 5 mg")?.warnings).toEqual([]);
  });
});
