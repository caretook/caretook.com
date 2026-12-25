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

// A table's cells, each known by its column's name or, under a name nobody knows, by what it holds. What says how
// a medicine is taken goes into the directions in the order the columns stand; what nobody understands leaves
// its row for a look. Read with the names the app has. Every page is made up.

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
const rowsOf = (page: readonly string[]) =>
  target.readRows({ lines: page.map((text) => ({ text })), barcodes: [] }).map((row) => ({
    name: row.reading.values.name,
    strength: row.reading.values.strength,
    directions: row.reading.values.directions,
    sure: !row.doubt,
  }));
const sure = (name: string, strength: string, directions: string) => ({
  name,
  strength,
  directions,
  sure: true,
});

describe("a column for how it is taken, by the names people give it", () => {
  it.each([
    [
      "How I use it, beside why",
      [
        "Medication\tHow I use it\tWhy I use it",
        "Lisinopril 10 mg tablet\t1 tablet every morning\tblood pressure",
        "Metformin 500 mg tablet\t1 tablet with supper\tsugar",
      ],
    ],
    [
      "How many, then when",
      [
        "Medicine\tStrength\tHow many\tWhen",
        "Lisinopril\t10 mg\t1 tablet\tevery morning",
        "Metformin\t500 mg\t1 tablet\twith supper",
      ],
    ],
    [
      "Take, after who ordered it",
      [
        "Medicine\tStrength\tPrescriber\tTake",
        "Lisinopril\t10 mg\tDr. Example\t1 tablet every morning",
        "Metformin\t500 mg\tDr. Example\t1 tablet with supper",
      ],
    ],
  ])("%s", (_, page) => {
    expect(rowsOf(page)).toEqual([
      sure("Lisinopril", "10 mg", "1 tablet every morning"),
      sure("Metformin", "500 mg", "1 tablet with supper"),
    ]);
  });
});

describe("a column's top of several names, one of them how it is taken", () => {
  it.each([
    ["Dose/Directions", "Medication\tDose/Directions"],
    ["Dose / Route / Frequency", "Medication\tDose / Route / Frequency"],
    ["Dose and Directions, before the reason", "Medication\tDose and Directions\tReason"],
  ])("%s", (_, top) => {
    const more = top.endsWith("Reason");
    expect(
      rowsOf([
        top,
        `Lisinopril 10 mg tablet\t1 tablet by mouth daily${more ? "\tblood pressure" : ""}`,
        `Metformin 500 mg tablet\t1 tablet by mouth twice daily${more ? "\tsugar" : ""}`,
      ]),
    ).toEqual([
      sure("Lisinopril", "10 mg", "1 tablet by mouth daily"),
      sure("Metformin", "500 mg", "1 tablet by mouth twice daily"),
    ]);
  });
});

describe("under a top nobody knows, a cell that is plainly how it is taken is that, in column order", () => {
  it.each([
    [
      "two columns nobody knows",
      [
        "Medication\tStrength\tStuff\tThings",
        "Lisinopril\t10 mg\t1 tablet\tevery morning",
        "Metformin\t500 mg\t2 tablets\twith supper",
      ],
    ],
    [
      "one, beside one whose name is known",
      [
        "Medication\tStrength\tAmount\tWhen",
        "Lisinopril\t10 mg\t1 tablet\tevery morning",
        "Metformin\t500 mg\t2 tablets\twith supper",
      ],
    ],
    [
      "one, before how often",
      [
        "Strength\tMedication\tQty each time\tHow often",
        "10 mg\tLisinopril\t1 tablet\tevery morning",
        "500 mg\tMetformin\t2 tablets\twith supper",
      ],
    ],
  ])("%s", (_, page) => {
    expect(rowsOf(page)).toEqual([
      sure("Lisinopril", "10 mg", "1 tablet every morning"),
      sure("Metformin", "500 mg", "2 tablets with supper"),
    ]);
  });

  it.each([
    ["words that say nothing of how", "blue oval", "white round"],
    ["a bare number, which may count anything", "30", "12"],
    ["how long a supply lasts", "30 days", "90 days"],
    ["words that may say a change", "not anymore", "at night only if sugar is high"],
  ])("%s: the cell goes into no value and its row waits", (_, first, second) => {
    const rows = rowsOf([
      "Medication\tStrength\tAmount\tThings",
      `Lisinopril\t10 mg\t1 tablet daily\t${first}`,
      `Metformin\t500 mg\t1 tablet twice daily\t${second}`,
    ]);
    expect(rows.map((row) => row.directions)).toEqual(["1 tablet daily", "1 tablet twice daily"]);
    expect(rows.map((row) => row.sure)).toEqual([false, false]);
  });

  it("a notes column stays unread, whatever it holds", () => {
    const rows = rowsOf([
      "Medication\tStrength\tDirections\tNotes",
      "Lisinopril\t10 mg\t1 tablet daily\twith food",
      "Metformin\t500 mg\t1 tablet twice daily\twith supper",
    ]);
    expect(rows.map((row) => row.directions)).toEqual(["1 tablet daily", "1 tablet twice daily"]);
    expect(rows.map((row) => row.sure)).toEqual([false, false]);
  });
});

describe("the way in, under its own column, is a part of how it is taken", () => {
  it.each([
    [
      "before the directions",
      [
        "Medication\tStrength\tRoute\tDirections",
        "Lisinopril\t10 mg\tby mouth\t1 tablet daily",
        "Metformin\t500 mg\tPO\t1 tablet twice daily",
      ],
      ["by mouth 1 tablet daily", "PO 1 tablet twice daily"],
    ],
    [
      "between the dose and how often",
      [
        "Medication\tStrength\tDose\tRoute\tFrequency",
        "Lisinopril\t10 mg\t1 tablet\tby mouth\tdaily",
        "Metformin\t500 mg\t1 tablet\tPO\ttwice daily",
      ],
      ["1 tablet by mouth daily", "1 tablet PO twice daily"],
    ],
    [
      "at the row's end",
      [
        "Medication\tStrength\tDirections\tVia",
        "Lisinopril\t10 mg\t1 tablet daily\tby mouth",
        "Metformin\t500 mg\t1 tablet twice daily\tPO",
      ],
      ["1 tablet daily by mouth", "1 tablet twice daily PO"],
    ],
  ])("%s", (_, page, directions) => {
    const rows = rowsOf(page);
    expect(rows.map((row) => row.directions)).toEqual(directions);
    expect(rows.map((row) => row.sure)).toEqual([true, true]);
  });

  it("words there that are more than the way in still hold their row", () => {
    const rows = rowsOf([
      "Medication\tStrength\tRoute\tDirections",
      "Lisinopril\t10 mg\tby mouth\t1 tablet daily",
      "Insulin glargine\t100 units/mL\tunder the skin of the belly\t20 units at bedtime",
    ]);
    expect(rows.map((row) => row.sure)).toEqual([true, false]);
    expect(rows[1]!.directions).toBe("20 units at bedtime");
  });
});

describe("a status column's plain word that it is still taken is no word left over", () => {
  it.each([
    ["Continue, under Status", "Status", "Continue"],
    ["Continue, under Action", "Action", "Continue"],
    ["Taking", "Status", "Taking"],
  ])("%s", (_, top, cell) => {
    expect(
      rowsOf([
        `Medication\tDirections\t${top}`,
        `Lisinopril 10 mg tablet\t1 tablet daily\t${cell}`,
        `Metformin 500 mg tablet\t1 tablet twice daily\t${cell}`,
      ]),
    ).toEqual([
      sure("Lisinopril", "10 mg", "1 tablet daily"),
      sure("Metformin", "500 mg", "1 tablet twice daily"),
    ]);
  });

  it.each([["New"], ["Changed"], ["Start"], ["Continue until gone"]])(
    "%s says more, and no row of its page is sure",
    (cell) => {
      const rows = rowsOf([
        "Medication\tDirections\tStatus",
        `Lisinopril 10 mg tablet\t1 tablet daily\t${cell}`,
        "Metformin 500 mg tablet\t1 tablet twice daily\tContinue",
      ]);
      expect(rows.map((row) => row.sure)).toEqual([false, false]);
    },
  );
});

describe("a dose that is a strength, beside how many are taken", () => {
  it.each([
    [
      "the time before the medicine",
      [
        "Time\tMedicine\tDose\tHow many",
        "7 AM\tLisinopril\t10 mg\t1 tablet",
        "7 AM\tMetformin\t500 mg\t2 tablets",
      ],
      ["7 AM 1 tablet", "7 AM 2 tablets"],
    ],
    [
      "no time",
      ["Medicine\tDose\tHow many", "Lisinopril\t10 mg\t1 tablet daily", "Metformin\t500 mg\t2 tablets daily"],
      ["1 tablet daily", "2 tablets daily"],
    ],
    [
      "the dose last",
      ["Medicine\tTake\tDose", "Lisinopril\t1 tablet daily\t10 mg", "Metformin\t2 tablets daily\t500 mg"],
      ["1 tablet daily", "2 tablets daily"],
    ],
  ])("%s: one whole one taken makes it the strength; two leave it for a look", (_, page, directions) => {
    const rows = rowsOf(page);
    expect(rows.map((row) => row.directions)).toEqual(directions);
    expect(rows.map((row) => row.strength)).toEqual(["10 mg", "500 mg"]);
    expect(rows.map((row) => row.sure)).toEqual([true, false]);
  });
});
