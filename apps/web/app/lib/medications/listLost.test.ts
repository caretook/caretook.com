import {
  genericOfDrug,
  matchDrug,
  medicationListTarget,
  nearDrug,
  nearestDrugs,
} from "@caretook/data/domain";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listedNames, nameLists } from "./drugNames";

// Two things a row must never be sure of: a dose taken for a strength (an insulin's units), and a row that
// lost words (the way in, said in a cell no value takes). Read with the names the app has. Every page is made up.

const { names } = nameLists(
  listedNames(readFileSync(new URL("./data/drugNames.txt", import.meta.url), "utf8")),
);
const target = medicationListTarget({
  matchName: (text: string) => matchDrug(text, names),
  nearestNames: (text: string) => nearestDrugs(text, names),
  genericOf: (name: string) => genericOfDrug(name, names),
  nearName: (text: string) => nearDrug(text, names),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
});
const rowOf = (name: string, page: readonly string[]) =>
  target
    .readRows({ lines: page.map((text) => ({ text })), barcodes: [] })
    .find(({ reading }) => (reading.values.name ?? reading.values.nameRead) === name);

describe("a few units are a dose, never a strength", () => {
  it.each([
    [
      "a line each",
      ["Lisinopril 10 mg - 1 tablet daily", "Basaglar 20 units at bedtime"],
      "20 units at bedtime",
    ],
    [
      "after a dash",
      ["Lisinopril 10 mg - 1 tablet daily", "Basaglar - 18 units at bedtime"],
      "18 units at bedtime",
    ],
    [
      "a table's strength cell",
      [
        "Medication\tStrength\tDirections",
        "Basaglar\t20 units\tat bedtime",
        "Lisinopril\t10 mg\t1 tablet daily",
      ],
      "20 units at bedtime",
    ],
  ])("%s", (_, page, directions) => {
    const row = rowOf("Basaglar", page)!;
    expect(row.reading.values.strength).toBeUndefined();
    expect(row.reading.values.directions).toBe(directions);
    // It waits for its strength, as any row without one.
    expect(row.reading.unsure).toContain("strength");
    expect(row.doubt).toBe("unsure");
  });

  it("leaves a strength per mL, and what a tablet holds, where they are", () => {
    const page = [
      "Lisinopril 10 mg - 1 tablet daily",
      "Basaglar 100 units/mL - 20 units at bedtime",
      "Heparin 5000 units every 12 hours",
      "Ergocalciferol 50,000 units - 1 capsule every Friday",
      "Vitamin E 100 IU - 1 capsule daily",
    ];
    expect(rowOf("Ergocalciferol", page)!.reading.values.strength).toBe("50,000 units");
    expect(rowOf("Vitamin E", page)!.reading.values.strength).toBe("100 IU");
    expect(rowOf("Basaglar", page)!.reading.values.strength).toBe("100 units/mL");
    expect(rowOf("Heparin", page)!.reading.values.strength).toBe("5000 units");
  });
});

describe("the way in, said in a cell of its own, holds its row for a look", () => {
  it.each([
    [
      "before the name",
      ["Route\tMedication\tStrength\tDirections", "By mouth\tLisinopril\t10 mg\t1 tablet daily"],
    ],
    [
      "after the strength",
      ["Medication\tStrength\tRoute\tDirections", "Lisinopril\t10 mg\tPO\t1 tablet daily"],
    ],
    [
      "at the row's end",
      ["Medication\tStrength\tDirections\tVia", "Lisinopril\t10 mg\t1 tablet daily\tBy mouth"],
    ],
  ])("%s", (_, page) => {
    const row = rowOf("Lisinopril", [...page, "Metformin\t500 mg\t\t"])!;
    expect(row.reading.values.strength).toBe("10 mg");
    expect(row.doubt).toBe("unsure");
  });

  it("an empty cell under it holds nothing", () => {
    const page = [
      "Route\tMedication\tStrength\tDirections",
      "\tLisinopril\t10 mg\t1 tablet daily",
      "\tMetformin\t500 mg\t1 tablet twice daily",
    ];
    expect(rowOf("Lisinopril", page)!.doubt).toBeUndefined();
  });
});
